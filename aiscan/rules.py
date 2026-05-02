from __future__ import annotations

from dataclasses import dataclass
import re

from aiscan.models import Severity


_FLAG_MAP = {
    "IGNORECASE": re.IGNORECASE,
    "MULTILINE": re.MULTILINE,
    "DOTALL": re.DOTALL,
}


@dataclass(frozen=True, slots=True)
class Rule:
    rule_id: str
    pattern: str
    message: str
    severity: Severity
    flags: tuple[str, ...] = ()

    def compile(self) -> re.Pattern[str]:
        value = 0
        for name in self.flags:
            if name not in _FLAG_MAP:
                raise ValueError(f"Unsupported regex flag: {name}")
            value |= _FLAG_MAP[name]
        return re.compile(self.pattern, value)


@dataclass(frozen=True, slots=True)
class CompiledRule:
    definition: Rule
    regex: re.Pattern[str]


def build_rules(raw_rules: list[dict[str, object]]) -> tuple[Rule, ...]:
    output: list[Rule] = []
    seen_ids: set[str] = set()

    for item in raw_rules:
        required = {"id", "pattern", "message", "severity"}
        missing = required - item.keys()
        if missing:
            names = ", ".join(sorted(missing))
            raise ValueError(f"Missing rule fields: {names}")

        rule_id = str(item["id"]).strip()
        if not rule_id:
            raise ValueError("Rule id must not be empty")
        if rule_id in seen_ids:
            raise ValueError(f"Duplicate rule id: {rule_id}")

        flags_raw = item.get("flags", [])
        if not isinstance(flags_raw, list):
            raise ValueError("Rule flags must be a list")
        flags = tuple(str(flag).strip().upper() for flag in flags_raw)

        rule = Rule(
            rule_id=rule_id,
            pattern=str(item["pattern"]),
            message=str(item["message"]),
            severity=Severity.from_str(str(item["severity"])),
            flags=flags,
        )
        rule.compile()
        seen_ids.add(rule_id)
        output.append(rule)

    output.sort(key=lambda rule: rule.rule_id)
    return tuple(output)


def compile_rules(rules: tuple[Rule, ...]) -> tuple[CompiledRule, ...]:
    return tuple(CompiledRule(definition=rule, regex=rule.compile()) for rule in rules)
