from __future__ import annotations

from abc import ABC, abstractmethod

from aiscan.models import Finding, ScanTarget
from aiscan.rules import CompiledRule, Rule, compile_rules


class ScannerPlugin(ABC):
    plugin_id: str
    category: str

    def __init__(self, rules: tuple[Rule, ...]) -> None:
        if not rules:
            raise ValueError(f"Plugin {self.plugin_id} has no rules")
        self._rules = rules
        self._compiled_rules: tuple[CompiledRule, ...] = compile_rules(rules)

    @property
    def rules(self) -> tuple[Rule, ...]:
        return self._rules

    @abstractmethod
    def scan(self, target: ScanTarget) -> tuple[Finding, ...]:
        raise NotImplementedError
