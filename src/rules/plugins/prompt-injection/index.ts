import type { RulePlugin } from "../../types";
import { ignorePriorInstructionsRule } from "./ignore-prior-instructions";
import { revealSystemPromptRule } from "./reveal-system-prompt";

export const promptInjectionPlugin: RulePlugin = {
  pluginId: "builtin.prompt-injection",
  name: "Built-in Prompt Injection Rules",
  version: "1.0.0",
  rules: [ignorePriorInstructionsRule, revealSystemPromptRule],
};
