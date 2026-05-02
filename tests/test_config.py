from __future__ import annotations

import json
from pathlib import Path
import tempfile
import unittest

from aiscan.config import load_plugins_from_config


class ConfigTests(unittest.TestCase):
    def test_can_disable_plugin(self) -> None:
        payload = {
            "plugins": {
                "unsafe_output": {
                    "enabled": False,
                }
            }
        }
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "scan5.json"
            path.write_text(json.dumps(payload), encoding="utf-8")
            plugins = load_plugins_from_config(path)

        ids = {plugin.plugin_id for plugin in plugins}
        self.assertNotIn("unsafe_output", ids)

    def test_custom_rule_override_is_merged(self) -> None:
        payload = {
            "plugins": {
                "prompt_injection": {
                    "rules": [
                        {
                            "id": "pi-custom",
                            "pattern": "custom bypass",
                            "message": "custom",
                            "severity": "high",
                            "flags": ["IGNORECASE"],
                        }
                    ]
                }
            }
        }
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "scan5.json"
            path.write_text(json.dumps(payload), encoding="utf-8")
            plugins = load_plugins_from_config(path)

        prompt_plugin = [plugin for plugin in plugins if plugin.plugin_id == "prompt_injection"][0]
        rule_ids = {rule.rule_id for rule in prompt_plugin.rules}
        self.assertIn("pi-custom", rule_ids)


if __name__ == "__main__":
    unittest.main()
