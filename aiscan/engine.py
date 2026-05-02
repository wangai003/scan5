from __future__ import annotations

from dataclasses import dataclass

from aiscan.models import Finding, ScanResult, ScanTarget
from aiscan.plugins.api_key_leak import ApiKeyLeakPlugin
from aiscan.plugins.base import ScannerPlugin
from aiscan.plugins.prompt_injection import PromptInjectionPlugin
from aiscan.plugins.sensitive_data import SensitiveDataPlugin
from aiscan.plugins.unsafe_output import UnsafeOutputPlugin


def default_plugins() -> tuple[ScannerPlugin, ...]:
    return (
        PromptInjectionPlugin.default(),
        SensitiveDataPlugin.default(),
        ApiKeyLeakPlugin.default(),
        UnsafeOutputPlugin.default(),
    )


@dataclass(frozen=True, slots=True)
class ScanEngine:
    plugins: tuple[ScannerPlugin, ...]

    def __post_init__(self) -> None:
        ids = [plugin.plugin_id for plugin in self.plugins]
        if len(ids) != len(set(ids)):
            raise ValueError("Duplicate plugin ids are not allowed")

    def scan_target(self, target: ScanTarget) -> ScanResult:
        findings: list[Finding] = []
        for plugin in self.plugins:
            findings.extend(plugin.scan(target))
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
        return ScanResult(target=target, findings=tuple(findings))

    def scan_targets(self, targets: tuple[ScanTarget, ...]) -> tuple[ScanResult, ...]:
        output = [self.scan_target(target) for target in targets]
        output.sort(key=lambda result: result.target.source)
        return tuple(output)


class Scanner:
    def __init__(self, plugins: tuple[ScannerPlugin, ...] | None = None) -> None:
        self._engine = ScanEngine(plugins=plugins or default_plugins())

    def scan_targets(self, targets: tuple[ScanTarget, ...]) -> tuple[ScanResult, ...]:
        if not targets:
            return tuple()
        return self._engine.scan_targets(targets)
