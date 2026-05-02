import { clampConfidence, isLikelyExampleText, runRegex } from "../../helpers";
import type { SecurityRule } from "../../types";

const PATTERN = /\bsk-[A-Za-z0-9]{20,}\b/g;

export const openAiKeyPatternRule: SecurityRule = {
  id: "api-key-leak-openai-key-pattern",
  name: "OpenAI Key Pattern",
  description:
    "Detects OpenAI-style API key tokens committed in source files or generated artifacts.",
  category: "api-key-leak",
  severity: "critical",
  requiresAnyTerms: ["sk-", "api", "token", "key", "secret"],
  fixSuggestion:
    "Revoke exposed keys immediately, rotate credentials, and inject secrets via secure environment configuration.",
  detect(context) {
    const raw = runRegex(PATTERN, context);
    return raw
      .map((match) => {
        const line = context.getLineFromOffset(match.start).text;
        if (isLikelyExampleText(line) || /redacted|masked/i.test(line)) {
          return null;
        }
        return {
          ...match,
          confidence: clampConfidence(0.95),
        };
      })
      .filter((value): value is NonNullable<typeof value> => value !== null);
  },
};
