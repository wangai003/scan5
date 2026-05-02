import { clampConfidence, isLikelyExampleText, runRegex } from "../../helpers";
import type { SecurityRule } from "../../types";

const PATTERN = /\b(password|passwd|pwd)\b\s*[:=]\s*['"][^'"\n]{8,}['"]/gi;

export const plaintextPasswordAssignmentRule: SecurityRule = {
  id: "sensitive-data-plaintext-password-assignment",
  name: "Plaintext Password Assignment",
  description:
    "Detects hardcoded plaintext password values assigned in code or config-like source files.",
  category: "sensitive-data",
  severity: "high",
  requiresAnyTerms: ["password", "passwd", "pwd"],
  fixSuggestion:
    "Replace hardcoded passwords with environment-managed secrets and avoid storing plaintext credentials.",
  detect(context) {
    const raw = runRegex(PATTERN, context);
    return raw
      .map((match) => {
        const line = context.getLineFromOffset(match.start).text;
        if (isLikelyExampleText(line)) {
          return null;
        }
        if (/process\.env|import\.meta\.env/i.test(line)) {
          return null;
        }
        return {
          ...match,
          confidence: clampConfidence(0.82),
        };
      })
      .filter((value): value is NonNullable<typeof value> => value !== null);
  },
};
