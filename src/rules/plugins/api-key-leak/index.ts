import type { RulePlugin } from "../../types";
import { awsAccessKeyPatternRule } from "./aws-access-key-pattern";
import { openAiKeyPatternRule } from "./openai-key-pattern";

export const apiKeyLeakPlugin: RulePlugin = {
  pluginId: "builtin.api-key-leak",
  name: "Built-in API Key Leakage Rules",
  version: "1.0.0",
  rules: [openAiKeyPatternRule, awsAccessKeyPatternRule],
};
