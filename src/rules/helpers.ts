import type { RuleContext, RuleMatch } from "./types";

export function runRegex(pattern: RegExp, context: RuleContext): RuleMatch[] {
  if (!pattern.flags.includes("g")) {
    throw new Error("Regex patterns used by runRegex must include the global flag");
  }

  pattern.lastIndex = 0;
  const results: RuleMatch[] = [];

  let next = pattern.exec(context.content);
  while (next) {
    const value = next[0] ?? "";
    if (!value) {
      break;
    }
    results.push({
      start: next.index,
      end: next.index + value.length,
      evidence: value,
      confidence: 0.75,
    });
    next = pattern.exec(context.content);
  }

  return results;
}

export function isLikelyExampleText(text: string): boolean {
  return /\b(example|sample|dummy|placeholder|mock|test)\b/i.test(text);
}

export function clampConfidence(value: number): number {
  if (value < 0) {
    return 0;
  }
  if (value > 1) {
    return 1;
  }
  return Math.round(value * 100) / 100;
}

export function isLikelyPatternDeclarationLine(line: string): boolean {
  return (
    /(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=\s*\/.+\/[gimsuy]*/.test(line) ||
    /\bpattern\b/i.test(line) ||
    /\brule\b/i.test(line)
  );
}

export function isLikelyPromptUsageLine(line: string): boolean {
  return /\b(prompt|instruction|message|input|query|content|user)\b/i.test(line);
}

export function isLikelyRuleMetadataLine(line: string): boolean {
  return /\b(id|name|description|fixSuggestion|requiresAnyTerms)\s*:/.test(line);
}
