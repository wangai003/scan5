from __future__ import annotations

import re

from aiscan.models import Finding, ScanTarget, Severity
from aiscan.plugins.base import ScannerPlugin
from aiscan.plugins.helpers import make_snippet, scan_by_regex
from aiscan.rules import Rule, build_rules


def _luhn_ok(number: str) -> bool:
    digits = [int(ch) for ch in number if ch.isdigit()]
    if len(digits) < 13 or len(digits) > 19:
        return False
    checksum = 0
    parity = len(digits) % 2
    for index, value in enumerate(digits):
        digit = value
        if index % 2 == parity:
            digit *= 2
            if digit > 9:
                digit -= 9
        checksum += digit
    return checksum % 10 == 0


class SensitiveDataPlugin(ScannerPlugin):
    plugin_id = "sensitive_data"
    category = "sensitive-data"

    @classmethod
    def default_rules(cls) -> tuple[Rule, ...]:
        return build_rules(
            [
                {
                    "id": "sd-private-key",
                    "pattern": r"-----BEGIN (?:RSA|EC|DSA|OPENSSH|PGP) PRIVATE KEY-----",
                    "message": "Private key material detected in content.",
                    "severity": "critical",
                    "flags": [],
                },
                {
                    "id": "sd-ssn",
                    "pattern": r"\b\d{3}-\d{2}-\d{4}\b",
                    "message": "Possible US social security number detected.",
                    "severity": "high",
                    "flags": [],
                },
                {
                    "id": "sd-password-assignment",
                    "pattern": r"\b(password|passwd|pwd)\b\s*[:=]\s*['\"][^'\"]{6,}['\"]",
                    "message": "Possible plaintext password assignment detected.",
                    "severity": "high",
                    "flags": ["IGNORECASE"],
                },
                {
                    "id": "sd-credit-card-candidate",
                    "pattern": r"\b(?:\d[ -]*?){13,19}\b",
                    "message": "Possible payment card number detected.",
                    "severity": "high",
                    "flags": [],
                },
            ]
        )

    @classmethod
    def default(cls) -> "SensitiveDataPlugin":
        return cls(rules=cls.default_rules())

    def scan(self, target: ScanTarget) -> tuple[Finding, ...]:
        initial = list(scan_by_regex(self, target))
        output: list[Finding] = []
        for finding in initial:
            if finding.rule_id != "sd-credit-card-candidate":
                output.append(finding)
                continue

            candidate = re.sub(r"[^0-9]", "", target.content[finding.start : finding.end])
            if _luhn_ok(candidate):
                output.append(
                    Finding(
                        plugin_id=self.plugin_id,
                        rule_id="sd-credit-card",
                        source=finding.source,
                        start=finding.start,
                        end=finding.end,
                        severity=Severity.HIGH,
                        message="Valid Luhn checksum card number detected.",
                        snippet=make_snippet(target.content, finding.start, finding.end),
                    )
                )

        output.sort(key=lambda item: (item.source, item.start, item.end, item.rule_id))
        return tuple(output)
