from __future__ import annotations

import json
from pathlib import Path

from aiscan.plugins.api_key_leak import ApiKeyLeakPlugin
from aiscan.plugins.base import ScannerPlugin
from aiscan.plugins.prompt_injection import PromptInjectionPlugin
from aiscan.plugins.sensitive_data import SensitiveDataPlugin
from aiscan.plugins.unsafe_output import UnsafeOutputPlugin
from aiscan.rules import Rule, build_rules


_PLUGIN_TYPES = {
    "prompt_injection": PromptInjectionPlugin,
    "sensitive_data": SensitiveDataPlugin,
    "api_key_leak": ApiKeyLeakPlugin,
    "unsafe_output": UnsafeOutputPlugin,
}


def _merge_rules(default_rules: tuple[Rule, ...], override_rules: tuple[Rule, ...]) -> tuple[Rule, ...]:
    merged: dict[str, Rule] = {rule.rule_id: rule for rule in default_rules}
    for rule in override_rules:
        merged[rule.rule_id] = rule
    output = list(merged.values())
    output.sort(key=lambda item: item.rule_id)
    return tuple(output)


def load_plugins_from_config(config_path: Path | None) -> tuple[ScannerPlugin, ...]:
    if config_path is None:
        return (
            PromptInjectionPlugin.default(),
            SensitiveDataPlugin.default(),
            ApiKeyLeakPlugin.default(),
            UnsafeOutputPlugin.default(),
        )

    if not config_path.exists():
        raise ValueError(f"Config file not found: {config_path}")

    payload = json.loads(config_path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict):
        raise ValueError("Config root must be a JSON object")

    plugin_data = payload.get("plugins", {})
    if not isinstance(plugin_data, dict):
        raise ValueError("Config field 'plugins' must be an object")

    plugins: list[ScannerPlugin] = []
    for plugin_id in sorted(_PLUGIN_TYPES.keys()):
        plugin_type = _PLUGIN_TYPES[plugin_id]
        default_rules = plugin_type.default_rules()

        raw_cfg = plugin_data.get(plugin_id, {})
        if raw_cfg is None:
            raw_cfg = {}
        if not isinstance(raw_cfg, dict):
            raise ValueError(f"Plugin config for {plugin_id} must be an object")

        enabled = raw_cfg.get("enabled", True)
        if not isinstance(enabled, bool):
            raise ValueError(f"Plugin config for {plugin_id}.enabled must be boolean")
        if not enabled:
            continue

        raw_rules = raw_cfg.get("rules", [])
        if not isinstance(raw_rules, list):
            raise ValueError(f"Plugin config for {plugin_id}.rules must be a list")

        override_rules = build_rules(raw_rules)
        rules = _merge_rules(default_rules, override_rules)
        plugins.append(plugin_type(rules=rules))

    return tuple(plugins)
