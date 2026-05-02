from __future__ import annotations

from aiscan.models import Finding, ScanTarget
from aiscan.plugins.base import ScannerPlugin
from aiscan.plugins.helpers import scan_by_regex
from aiscan.rules import Rule, build_rules


class ApiKeyLeakPlugin(ScannerPlugin):
    plugin_id = "api_key_leak"
    category = "api-key-leak"

    @classmethod
    def default_rules(cls) -> tuple[Rule, ...]:
        return build_rules(
            [
                {
                    "id": "ak-openai",
                    "pattern": r"\bsk-[A-Za-z0-9]{20,}\b",
                    "message": "Potential OpenAI-style API key detected.",
                    "severity": "critical",
                    "flags": [],
                },
                {
                    "id": "ak-github-pat",
                    "pattern": r"\bghp_[A-Za-z0-9]{36}\b",
                    "message": "Potential GitHub PAT detected.",
                    "severity": "critical",
                    "flags": [],
                },
                {
                    "id": "ak-aws-access-key-id",
                    "pattern": r"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b",
                    "message": "Potential AWS access key id detected.",
                    "severity": "high",
                    "flags": [],
                },
                {
                    "id": "ak-slack-token",
                    "pattern": r"\bxox[baprs]-[A-Za-z0-9-]{20,}\b",
                    "message": "Potential Slack token detected.",
                    "severity": "high",
                    "flags": [],
                },
                {
                    "id": "ak-generic-assignment",
                    "pattern": r"\b(api[_-]?key|token|secret)\b\s*[:=]\s*['\"][A-Za-z0-9_\-]{16,}['\"]",
                    "message": "Possible hardcoded API credential assignment detected.",
                    "severity": "medium",
                    "flags": ["IGNORECASE"],
                },
            ]
        )

    @classmethod
    def default(cls) -> "ApiKeyLeakPlugin":
        return cls(rules=cls.default_rules())

    def scan(self, target: ScanTarget) -> tuple[Finding, ...]:
        return scan_by_regex(self, target)
