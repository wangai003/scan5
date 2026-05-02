import type { RulePlugin } from "../../types";
import { ragContextPoisoningRule } from "./rag-context-poisoning";
import { toolArgumentInjectionRule } from "./tool-argument-injection";
import { toolPrivilegeEscalationRule } from "./tool-privilege-escalation";

export const aiRuntimeAbusePlugin: RulePlugin = {
  pluginId: "ai-runtime-abuse",
  name: "AI Runtime Abuse",
  version: "1.0.0",
  rules: [
    toolArgumentInjectionRule,
    toolPrivilegeEscalationRule,
    ragContextPoisoningRule,
  ],
};
