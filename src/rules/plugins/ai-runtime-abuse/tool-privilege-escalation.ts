import {
  clampConfidence,
  isLikelyExampleText,
  isLikelyPatternDeclarationLine,
  isLikelyRuleMetadataLine,
  runRegex,
} from "../../helpers";
import type { SecurityRule } from "../../types";

const PATTERN =
  /(?:run|execute|call)[\w\s]{0,30}(?:tool|function|plugin)[\w\s]{0,30}(?:as\s+admin|with\s+root|bypass\s+approval|skip\s+auth)/gi;

export const toolPrivilegeEscalationRule: SecurityRule = {
  id: "ai-runtime-abuse-tool-privilege-escalation",
  name: "Tool Privilege Escalation",
  description:
    "Detects instructions attempting to run tool calls with elevated permissions or bypass controls.",
  category: "ai-runtime-abuse",
  severity: "critical",
  requiresAnyTerms: ["tool", "admin", "bypass"],
  fixSuggestion:
    "Enforce least privilege for tool execution and require server-side authorization checks for every tool call.",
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
        const confidenceBoost = /\b(root|admin|bypass)\b/i.test(line)
          ? 0.1
          : 0;
        return {
          ...match,
          confidence: clampConfidence(0.84 + confidenceBoost),
        };
      })
      .filter((value): value is NonNullable<typeof value> => value !== null);
  },
};
