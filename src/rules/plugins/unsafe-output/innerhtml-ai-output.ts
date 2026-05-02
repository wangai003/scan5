import { clampConfidence, runRegex } from "../../helpers";
import type { SecurityRule } from "../../types";

const PATTERN = /\.innerHTML\s*=\s*[^\n;]*/gi;

export const innerHtmlAiOutputRule: SecurityRule = {
  id: "unsafe-output-innerhtml-ai-output",
  name: "AI Output Written to innerHTML",
  description:
    "Detects browser DOM sinks where model output appears to be inserted into innerHTML without sanitization.",
  category: "unsafe-output",
  severity: "high",
  requiresAnyTerms: ["innerhtml", "assistant", "model", "response", "generated", "ai", "llm"],
  fixSuggestion:
    "Use textContent or apply robust HTML sanitization before assigning model output to DOM HTML sinks.",
  detect(context) {
    const raw = runRegex(PATTERN, context);
    return raw
      .map((match) => {
        const line = context.getLineFromOffset(match.start).text;
        if (!/(ai|llm|model|assistant|response|generated)/i.test(line)) {
          return null;
        }
        if (/dompurify|sanitize|sanitizer/i.test(line)) {
          return null;
        }
        return {
          ...match,
          confidence: clampConfidence(0.83),
        };
      })
      .filter((value): value is NonNullable<typeof value> => value !== null);
  },
};
