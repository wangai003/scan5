import { clampConfidence, isLikelyExampleText, runRegex } from "../../helpers";
import type { SecurityRule } from "../../types";

const PATTERN = /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g;

export const awsAccessKeyPatternRule: SecurityRule = {
  id: "api-key-leak-aws-access-key-pattern",
  name: "AWS Access Key ID Pattern",
  description:
    "Detects AWS access key identifiers and uses contextual checks to reduce random token false positives.",
  category: "api-key-leak",
  severity: "high",
  requiresAnyTerms: ["akia", "asia", "aws", "credential", "access_key", "secret"],
  fixSuggestion:
    "Move keys to AWS IAM roles or secret managers, and rotate any exposed credentials.",
  detect(context) {
    const raw = runRegex(PATTERN, context);
    return raw
      .map((match) => {
        const line = context.getLineFromOffset(match.start).text;
        if (isLikelyExampleText(line)) {
          return null;
        }
        if (/\b(import|export)\b/.test(line)) {
          return null;
        }
        if (!/aws|access[_-]?key|secret|credential/i.test(line)) {
          return null;
        }
        return {
          ...match,
          confidence: clampConfidence(0.86),
        };
      })
      .filter((value): value is NonNullable<typeof value> => value !== null);
  },
};
