import { AppError } from "../errors";
import { loadBuiltinPlugins } from "./plugins";
import type { RulePlugin, SecurityRule } from "./types";
import { createHash } from "node:crypto";

export type LoadedRule = {
  pluginId: string;
  pluginVersion: string;
  rule: SecurityRule;
};

function validatePlugin(plugin: RulePlugin): void {
  if (!plugin.pluginId.trim()) {
    throw new AppError("INVALID_RULE_PLUGIN", "Plugin id must not be empty", 2);
  }
  if (!plugin.name.trim()) {
    throw new AppError("INVALID_RULE_PLUGIN", `Plugin ${plugin.pluginId} has empty name`, 2);
  }
  if (!plugin.version.trim()) {
    throw new AppError("INVALID_RULE_PLUGIN", `Plugin ${plugin.pluginId} has empty version`, 2);
  }
}

function validateRule(pluginId: string, rule: SecurityRule): void {
  if (!rule.id.trim()) {
    throw new AppError("INVALID_RULE", `Plugin ${pluginId} has a rule with empty id`, 2);
  }
  if (!rule.name.trim()) {
    throw new AppError("INVALID_RULE", `Rule ${rule.id} has empty name`, 2);
  }
  if (!rule.description.trim()) {
    throw new AppError("INVALID_RULE", `Rule ${rule.id} has empty description`, 2);
  }
  if (!rule.fixSuggestion.trim()) {
    throw new AppError("INVALID_RULE", `Rule ${rule.id} has empty fix suggestion`, 2);
  }
}

export function loadRules(extraPlugins: readonly RulePlugin[] = []): readonly LoadedRule[] {
  const plugins: RulePlugin[] = [...loadBuiltinPlugins(), ...extraPlugins];
  const pluginIds = new Set<string>();
  const ruleIds = new Set<string>();
  const loaded: LoadedRule[] = [];

  for (const plugin of plugins) {
    validatePlugin(plugin);
    if (pluginIds.has(plugin.pluginId)) {
      throw new AppError("INVALID_RULE_PLUGIN", `Duplicate plugin id: ${plugin.pluginId}`, 2);
    }
    pluginIds.add(plugin.pluginId);

    for (const rule of plugin.rules) {
      validateRule(plugin.pluginId, rule);
      if (ruleIds.has(rule.id)) {
        throw new AppError("INVALID_RULE", `Duplicate rule id: ${rule.id}`, 2);
      }
      ruleIds.add(rule.id);
      loaded.push({
        pluginId: plugin.pluginId,
        pluginVersion: plugin.version,
        rule,
      });
    }
  }

  loaded.sort((a, b) => a.rule.id.localeCompare(b.rule.id));
  return loaded;
}

export function getRulePackVersion(extraPlugins: readonly RulePlugin[] = []): string {
  const plugins: RulePlugin[] = [...loadBuiltinPlugins(), ...extraPlugins];
  const material = plugins
    .map((plugin) => {
      const ruleIds = plugin.rules.map((rule) => rule.id).sort().join(",");
      return `${plugin.pluginId}@${plugin.version}:${ruleIds}`;
    })
    .sort()
    .join("|");

  const digest = createHash("sha256").update(material).digest("hex").slice(0, 12);
  return `rpv:${digest}`;
}
