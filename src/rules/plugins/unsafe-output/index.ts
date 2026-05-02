import type { RulePlugin } from "../../types";
import { dynamicExecAiOutputRule } from "./dynamic-exec-ai-output";
import { innerHtmlAiOutputRule } from "./innerhtml-ai-output";

export const unsafeOutputPlugin: RulePlugin = {
  pluginId: "builtin.unsafe-output",
  name: "Built-in Unsafe Output Rules",
  version: "1.0.0",
  rules: [innerHtmlAiOutputRule, dynamicExecAiOutputRule],
};
