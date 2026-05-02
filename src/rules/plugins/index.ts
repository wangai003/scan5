import type { RulePlugin } from "../types";
import { aiRuntimeAbusePlugin } from "./ai-runtime-abuse";
import { apiKeyLeakPlugin } from "./api-key-leak";
import { promptInjectionPlugin } from "./prompt-injection";
import { sensitiveDataPlugin } from "./sensitive-data";
import { unsafeOutputPlugin } from "./unsafe-output";

export function loadBuiltinPlugins(): readonly RulePlugin[] {
  return [
    promptInjectionPlugin,
    sensitiveDataPlugin,
    apiKeyLeakPlugin,
    unsafeOutputPlugin,
    aiRuntimeAbusePlugin,
  ];
}
