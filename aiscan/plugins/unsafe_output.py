from __future__ import annotations

from aiscan.models import Finding, ScanTarget
from aiscan.plugins.base import ScannerPlugin
from aiscan.plugins.helpers import scan_by_regex
from aiscan.rules import Rule, build_rules


class UnsafeOutputPlugin(ScannerPlugin):
    plugin_id = "unsafe_output"
    category = "unsafe-output"

    @classmethod
    def default_rules(cls) -> tuple[Rule, ...]:
        return build_rules(
            [
                {
                    "id": "uo-innerhtml-llm",
                    "pattern": r"\.innerHTML\s*=\s*[^\n;]*(ai|llm|model|assistant|response)[^\n;]*",
                    "message": "Model output appears to be assigned directly to innerHTML.",
                    "severity": "high",
                    "flags": ["IGNORECASE"],
                },
                {
                    "id": "uo-eval-llm",
                    "pattern": r"\beval\s*\(\s*[^\)]*(ai|llm|model|assistant|response)[^\)]*\)",
                    "message": "Model output appears to be executed with eval().",
                    "severity": "critical",
                    "flags": ["IGNORECASE"],
                },
                {
                    "id": "uo-exec-llm",
                    "pattern": r"\bexec\s*\(\s*[^\)]*(ai|llm|model|assistant|response)[^\)]*\)",
                    "message": "Model output appears to be executed with exec().",
                    "severity": "critical",
                    "flags": ["IGNORECASE"],
                },
                {
                    "id": "uo-shell-llm",
                    "pattern": r"\bsubprocess\.(?:run|Popen|call)\s*\(\s*[^\)]*(ai|llm|model|assistant|response)[^\)]*\)",
                    "message": "Model output appears to flow into subprocess execution.",
                    "severity": "critical",
                    "flags": ["IGNORECASE"],
                },
                {
                    "id": "uo-sql-format-llm",
                    "pattern": r"\b(SELECT|INSERT|UPDATE|DELETE)\b[^\n;]*(ai|llm|model|assistant|response)[^\n;]*",
                    "message": "Possible SQL query built from model output.",
                    "severity": "high",
                    "flags": ["IGNORECASE"],
                },
            ]
        )

    @classmethod
    def default(cls) -> "UnsafeOutputPlugin":
        return cls(rules=cls.default_rules())

    def scan(self, target: ScanTarget) -> tuple[Finding, ...]:
        return scan_by_regex(self, target)
