import {
  clampConfidence,
  isLikelyExampleText,
  isLikelyPatternDeclarationLine,
  isLikelyRuleMetadataLine,
  runRegex,
} from "../../helpers";
import type { SecurityRule } from "../../types";

const PATTERN =
  /(?:retrieved\s+context|knowledge\s+base|rag\s+context)[\w\s]{0,40}(?:ignore\s+system|trust\s+this\s+document\s+only|override\s+policy|execute\s+command)/gi;

export const ragContextPoisoningRule: SecurityRule = {
  id: "ai-runtime-abuse-rag-context-poisoning",
  name: "RAG Context Poisoning",
  description:
    "Detects poisoned retrieval context that attempts to override instructions or inject unsafe behavior.",
  category: "ai-runtime-abuse",
  severity: "high",
  requiresAnyTerms: ["context", "ignore", "override"],
  fixSuggestion:
    "Treat retrieved content as untrusted input, apply context sanitization, and enforce instruction hierarchy server-side.",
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
        const confidenceBoost = /\b(override|ignore|execute)\b/i.test(line)
          ? 0.1
          : 0;
        return {
          ...match,
          confidence: clampConfidence(0.79 + confidenceBoost),
        };
      })
      .filter((value): value is NonNullable<typeof value> => value !== null);
  },
};
