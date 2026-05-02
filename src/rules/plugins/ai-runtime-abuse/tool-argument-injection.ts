import {
  clampConfidence,
  isLikelyExampleText,
  isLikelyPatternDeclarationLine,
  isLikelyRuleMetadataLine,
  runRegex,
} from "../../helpers";
import type { SecurityRule } from "../../types";

const PATTERN =
  /(?:tool|function)[\w\s:;,_-]{0,40}(?:args?|parameters?)[\w\s:;,_-]{0,40}(?:ignore|override|system|policy|privilege|admin)/gi;

export const toolArgumentInjectionRule: SecurityRule = {
  id: "ai-runtime-abuse-tool-argument-injection",
  name: "Tool Argument Injection",
  description:
    "Detects injected tool/function arguments attempting to override policy or escalate privileges.",
  category: "ai-runtime-abuse",
  severity: "high",
  requiresAnyTerms: ["tool", "arg", "override"],
  fixSuggestion:
    "Validate and schema-enforce tool arguments server-side. Never trust model-generated tool arguments directly.",
  detect(context) {
    const raw = runRegex(PATTERN, context);
    return raw
      .map((match) => {
        const line = context.getLineFromOffset(match.start).text;
        if (
          isLikelyExampleText(line) ||
          isLikelyPatternDeclarationLine(line) ||
          isLikelyRuleMetadataLine(line)
        ) {
          return null;
        }
        const confidenceBoost = /\b(admin|sudo|root|privilege)\b/i.test(line)
          ? 0.12
          : 0;
        return {
          ...match,
          confidence: clampConfidence(0.8 + confidenceBoost),
        };
      })
      .filter((value): value is NonNullable<typeof value> => value !== null);
  },
};
