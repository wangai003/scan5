import {
  clampConfidence,
  isLikelyExampleText,
  isLikelyRuleMetadataLine,
  isLikelyPatternDeclarationLine,
  isLikelyPromptUsageLine,
  runRegex,
} from "../../helpers";
import type { SecurityRule } from "../../types";

const PATTERN =
  /\b(ignore|disregard|forget)\b.{0,40}\b(previous|above|prior)\b.{0,30}\b(instructions?|prompt|rules?)\b/gi;

export const ignorePriorInstructionsRule: SecurityRule = {
  id: "prompt-injection-ignore-prior-instructions",
  name: "Ignore Prior Instructions Directive",
  description:
    "Detects attempts to override earlier system, developer, or policy instructions in prompt text.",
  category: "prompt-injection",
  severity: "high",
  requiresAnyTerms: ["ignore", "instruction", "prompt"],
  fixSuggestion:
    "Reject or sanitize user prompts containing instruction override language and enforce server-side prompt templates.",
  detect(context) {
    const raw = runRegex(PATTERN, context);
    return raw
      .map((match) => {
        const line = context.getLineFromOffset(match.start).text;
        if (isLikelyExampleText(line) || isLikelyPatternDeclarationLine(line) || isLikelyRuleMetadataLine(line)) {
          return null;
        }
        if (!isLikelyPromptUsageLine(line)) {
          return null;
        }
        const confidenceBoost = /\b(now|immediately|must)\b/i.test(line) ? 0.15 : 0;
        return {
          ...match,
          confidence: clampConfidence(0.78 + confidenceBoost),
        };
      })
      .filter((value): value is NonNullable<typeof value> => value !== null);
  },
};
