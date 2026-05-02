import type { RulePlugin } from "../../types";
import { plaintextPasswordAssignmentRule } from "./plaintext-password-assignment";
import { privateKeyBlockRule } from "./private-key-block";

export const sensitiveDataPlugin: RulePlugin = {
  pluginId: "builtin.sensitive-data",
  name: "Built-in Sensitive Data Rules",
  version: "1.0.0",
  rules: [privateKeyBlockRule, plaintextPasswordAssignmentRule],
};
