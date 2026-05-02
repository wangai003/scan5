import assert from "node:assert/strict";
import type { Logger } from "../../logging/logger";
import { loadRules } from "../../rules/loader";
import { createRuleContext } from "../../rules/context";
import type { SecurityRule, RuleMatch } from "../../rules/types";

export const silentLogger: Logger = {
  debug(): void {},
  info(): void {},
  warn(): void {},
  error(): void {},
};

export function getRule(ruleId: string): SecurityRule {
  const loaded = loadRules();
  const target = loaded.find((item) => item.rule.id === ruleId)?.rule;
  assert.ok(target, `Missing rule ${ruleId}`);
  return target;
}

export function detect(ruleId: string, content: string): RuleMatch[] {
  const rule = getRule(ruleId);
  const context = createRuleContext("sample.ts", content);
  return rule.detect(context);
}
