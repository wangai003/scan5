import { clampConfidence, runRegex } from "../../helpers";
import type { SecurityRule } from "../../types";

const PATTERN = /(?:\beval\b\s*\([^\n;]*\)|\bnew\s+Function\s*\([^\n;]*\))/g;

export const dynamicExecAiOutputRule: SecurityRule = {
  id: "unsafe-output-dynamic-exec-ai-output",
  name: "Dynamic Execution of AI Output",
  description:
    "Detects dynamic execution sinks receiving likely model-controlled content through eval or Function constructors.",
  category: "unsafe-output",
  severity: "critical",
  requiresAnyTerms: ["eval", "function", "assistant", "model", "response", "generated", "ai", "llm"],
  fixSuggestion:
    "Remove dynamic execution of model output and use strict command allowlists or structured interpreters.",
  detect(context) {
    const raw = runRegex(PATTERN, context);
    return raw
      .map((match) => {
        const line = context.getLineFromOffset(match.start).text;
        if (!/(ai|llm|model|assistant|response|generated)/i.test(line)) {
          return null;
        }
        if (/\b(?:eval|new\s+Function)\b/.test(line) && /(sanitize|allowlist|schema\s*validate)/i.test(line)) {
          return null;
        }
        return {
          ...match,
          confidence: clampConfidence(0.9),
        };
      })
      .filter((value): value is NonNullable<typeof value> => value !== null);
  },
};
