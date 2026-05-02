from __future__ import annotations

from dataclasses import dataclass
from enum import IntEnum


class Severity(IntEnum):
    LOW = 1
    MEDIUM = 2
    HIGH = 3
    CRITICAL = 4

    @classmethod
    def from_str(cls, value: str) -> "Severity":
        normalized = value.strip().lower()
        mapping = {
            "low": cls.LOW,
            "medium": cls.MEDIUM,
            "high": cls.HIGH,
            "critical": cls.CRITICAL,
        }
        if normalized not in mapping:
            raise ValueError(f"Unsupported severity: {value}")
        return mapping[normalized]

    def as_str(self) -> str:
        return self.name.lower()


@dataclass(frozen=True, slots=True)
class ScanTarget:
    source: str
    content: str


@dataclass(frozen=True, slots=True)
class Finding:
    plugin_id: str
    rule_id: str
    source: str
    start: int
    end: int
    severity: Severity
    message: str
    snippet: str

    def to_dict(self) -> dict[str, object]:
        return {
            "plugin_id": self.plugin_id,
            "rule_id": self.rule_id,
            "source": self.source,
            "start": self.start,
            "end": self.end,
            "severity": self.severity.as_str(),
            "message": self.message,
            "snippet": self.snippet,
        }


@dataclass(frozen=True, slots=True)
class ScanResult:
    target: ScanTarget
    findings: tuple[Finding, ...]

    def to_dict(self) -> dict[str, object]:
        findings = [item.to_dict() for item in self.findings]
        severities = {
            "low": 0,
            "medium": 0,
            "high": 0,
            "critical": 0,
        }
        for finding in self.findings:
            severities[finding.severity.as_str()] += 1

        return {
            "target": self.target.source,
            "total_findings": len(self.findings),
            "severities": severities,
            "findings": findings,
        }
