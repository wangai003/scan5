import type { AuditReport, ReportDelta } from "./schema";

function severityRank(severity: string): number {
  switch (severity) {
    case "critical":
      return 4;
    case "high":
      return 3;
    case "medium":
      return 2;
    case "low":
      return 1;
    default:
      return 0;
  }
}

export function computeReportDelta(current: AuditReport, baseline: AuditReport): ReportDelta {
  const currentKeys = new Set(current.issues.map((issue) => issue.issueKey));
  const baselineKeys = new Set(baseline.issues.map((issue) => issue.issueKey));

  let newIssueCount = 0;
  let unchangedIssueCount = 0;
  let newHighOrCriticalCount = 0;

  for (const issue of current.issues) {
    if (baselineKeys.has(issue.issueKey)) {
      unchangedIssueCount += 1;
      continue;
    }
    newIssueCount += 1;
    if (severityRank(issue.severity) >= severityRank("high")) {
      newHighOrCriticalCount += 1;
    }
  }

  let resolvedIssueCount = 0;
  for (const issueKey of baselineKeys) {
    if (!currentKeys.has(issueKey)) {
      resolvedIssueCount += 1;
    }
  }

  return {
    baselineIssueCount: baseline.issues.length,
    currentIssueCount: current.issues.length,
    newIssueCount,
    resolvedIssueCount,
    unchangedIssueCount,
    newHighOrCriticalCount,
  };
}
