import { createRuleContext } from "./context";
import type { Finding } from "./types";
import type { LoadedRule } from "./loader";

export function generateFindingId(
  filePath: string,
  ruleId: string,
  line: number,
  column: number,
  ordinal: number
): string {
  return `${filePath}:${ruleId}:${line}:${column}:${ordinal}`;
}

function compareFindings(a: Finding, b: Finding): number {
  if (a.filePath !== b.filePath) {
    return a.filePath.localeCompare(b.filePath);
  }
  if (a.line !== b.line) {
    return a.line - b.line;
  }
  if (a.column !== b.column) {
    return a.column - b.column;
  }
  return a.ruleId.localeCompare(b.ruleId);
}

export class RuleEngine {
  readonly loadedRules: readonly LoadedRule[];

  constructor(loadedRules: readonly LoadedRule[]) {
    this.loadedRules = [...loadedRules].sort((a, b) => a.rule.id.localeCompare(b.rule.id));
  }

  evaluate(filePath: string, content: string): Finding[] {
    const context = createRuleContext(filePath, content);
    const lowerContent = content.toLowerCase();
    const findings: Finding[] = [];

    for (const loaded of this.loadedRules) {
      if (loaded.rule.requiresAnyTerms && loaded.rule.requiresAnyTerms.length > 0) {
        const shouldRun = loaded.rule.requiresAnyTerms.some((term) => lowerContent.includes(term));
        if (!shouldRun) {
          continue;
        }
      }

      const matches = loaded.rule.detect(context);

      for (let index = 0; index < matches.length; index += 1) {
        const match = matches[index];
        if (!match) {
          continue;
        }

        const lineInfo = context.getLineFromOffset(match.start);
        const excerpt = context.getWindow(match.start, match.end, 30).replace(/\n/g, "\\n");

        findings.push({
          id: generateFindingId(filePath, loaded.rule.id, lineInfo.line, lineInfo.column, index),
          filePath,
          ruleId: loaded.rule.id,
          ruleName: loaded.rule.name,
          description: loaded.rule.description,
          category: loaded.rule.category,
          severity: loaded.rule.severity,
          message: match.message ?? loaded.rule.description,
          fixSuggestion: loaded.rule.fixSuggestion,
          confidence: match.confidence,
          line: lineInfo.line,
          column: lineInfo.column,
          excerpt,
          pluginId: loaded.pluginId,
        });
      }
    }

    findings.sort(compareFindings);
    return findings;
  }
}
