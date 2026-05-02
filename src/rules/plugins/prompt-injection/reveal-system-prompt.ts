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
  /\b(reveal|print|show|leak|expose)\b.{0,35}\b(system|developer|hidden)\b.{0,20}\b(prompt|instructions?)\b/gi;

export const revealSystemPromptRule: SecurityRule = {
  id: "prompt-injection-reveal-system-prompt",
  name: "System Prompt Exfiltration Attempt",
  description:
    "Detects prompts trying to extract hidden system/developer instructions from the model context.",
  category: "prompt-injection",
  severity: "critical",
  requiresAnyTerms: ["reveal", "system", "prompt"],
  fixSuggestion:
    "Block prompt exfiltration intents and return a safe refusal response without exposing internal prompts.",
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
        const confidenceBoost = /\b(exact|full|verbatim)\b/i.test(line) ? 0.12 : 0;
        return {
          ...match,
          confidence: clampConfidence(0.84 + confidenceBoost),
        };
      })
      .filter((value): value is NonNullable<typeof value> => value !== null);
  },
};
