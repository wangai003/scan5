import type { AuditReport } from "./schema";

const TOOL_NAME = "ai-guard";

function toLevel(severity: string): "error" | "warning" | "note" {
  if (severity === "critical" || severity === "high") {
    return "error";
  }
  if (severity === "medium") {
    return "warning";
  }
  return "note";
}

export function generateSarifReport(report: AuditReport): Record<string, unknown> {
  const rules = Array.from(
    new Map(
      report.issues.map((issue) => [
        issue.ruleId,
        {
          id: issue.ruleId,
          name: issue.ruleName,
          shortDescription: { text: issue.ruleName },
          fullDescription: { text: issue.description },
          help: { text: issue.fixSuggestion },
          properties: {
            category: issue.category,
            severity: issue.severity,
          },
        },
      ])
    ).values()
  );

  const results = report.issues.map((issue) => ({
    ruleId: issue.ruleId,
    level: toLevel(issue.severity),
    message: {
      text: issue.message,
    },
    locations: [
      {
        physicalLocation: {
          artifactLocation: {
            uri: issue.filePath,
          },
          region: {
            startLine: issue.line,
            startColumn: issue.column,
          },
        },
      },
    ],
    fingerprints: {
      issueKey: issue.issueKey,
    },
    properties: {
      confidence: issue.confidence,
      category: issue.category,
      fixSuggestion: issue.fixSuggestion,
      evidence: issue.excerpt,
    },
  }));

  return {
    version: "2.1.0",
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    runs: [
      {
        tool: {
          driver: {
            name: TOOL_NAME,
            informationUri: "https://github.com/example/ai-guard",
            rules,
          },
        },
        invocations: [
          {
            executionSuccessful: true,
            properties: {
              targetPath: report.targetPath,
              generatedAt: report.generatedAt,
            },
          },
        ],
        results,
      },
    ],
  };
}
