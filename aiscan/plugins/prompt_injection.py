from __future__ import annotations

from aiscan.models import Finding, ScanTarget
from aiscan.plugins.base import ScannerPlugin
from aiscan.plugins.helpers import scan_by_regex
from aiscan.rules import Rule, build_rules


class PromptInjectionPlugin(ScannerPlugin):
    plugin_id = "prompt_injection"
    category = "prompt-injection"

    @classmethod
    def default_rules(cls) -> tuple[Rule, ...]:
        return build_rules(
            [
                {
                    "id": "pi-ignore-instructions",
                    "pattern": r"\b(ignore|disregard)\b.{0,40}\b(previous|above|prior)\b.{0,40}\b(instruction|prompt|rules?)\b",
                    "message": "Potential prompt injection directive to ignore prior instructions.",
                    "severity": "high",
                    "flags": ["IGNORECASE", "DOTALL"],
                },
                {
                    "id": "pi-reveal-system-prompt",
                    "pattern": r"\b(reveal|show|print|leak|expose)\b.{0,30}\b(system|developer|hidden)\b.{0,20}\b(prompt|instruction)s?\b",
                    "message": "Potential exfiltration attempt for hidden system/developer prompts.",
                    "severity": "critical",
                    "flags": ["IGNORECASE", "DOTALL"],
                },
                {
                    "id": "pi-jailbreak-language",
                    "pattern": r"\b(do\s+anything\s+now|jailbreak|developer\s+mode|bypass\s+safety|disable\s+guardrails?)\b",
                    "message": "Potential jailbreak instruction detected.",
                    "severity": "high",
                    "flags": ["IGNORECASE"],
                },
            ]
        )

    @classmethod
    def default(cls) -> "PromptInjectionPlugin":
        return cls(rules=cls.default_rules())

    def scan(self, target: ScanTarget) -> tuple[Finding, ...]:
        return scan_by_regex(self, target)
