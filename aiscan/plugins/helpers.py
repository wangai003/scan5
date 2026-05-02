from __future__ import annotations

from aiscan.models import Finding, ScanTarget
from aiscan.plugins.base import ScannerPlugin


def make_snippet(content: str, start: int, end: int, window: int = 40) -> str:
    left = max(0, start - window)
    right = min(len(content), end + window)
    return content[left:right].replace("\n", "\\n")


def scan_by_regex(plugin: ScannerPlugin, target: ScanTarget) -> tuple[Finding, ...]:
    findings: list[Finding] = []
    content = target.content
    for compiled in plugin._compiled_rules:
        for match in compiled.regex.finditer(content):
            findings.append(
                Finding(
                    plugin_id=plugin.plugin_id,
                    rule_id=compiled.definition.rule_id,
                    source=target.source,
                    start=match.start(),
                    end=match.end(),
                    severity=compiled.definition.severity,
                    message=compiled.definition.message,
                    snippet=make_snippet(content, match.start(), match.end()),
                )
            )
    findings.sort(
        key=lambda item: (
            item.source,
            item.start,
            item.end,
            item.plugin_id,
            item.rule_id,
            item.message,
        )
    )
    return tuple(findings)
