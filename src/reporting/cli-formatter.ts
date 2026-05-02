import type { AuditReport } from "./schema";
import type { RuleSeverity } from "../rules/types";

const RESET = "\u001b[0m";
const COLORS: Record<RuleSeverity, string> = {
  critical: "\u001b[38;5;196m",
  high: "\u001b[38;5;208m",
  medium: "\u001b[38;5;220m",
  low: "\u001b[38;5;33m",
};

const USE_COLOR = Boolean(process.stdout.isTTY);

function colorize(severity: RuleSeverity, value: string): string {
  if (!USE_COLOR) {
    return value;
  }
  return `${COLORS[severity]}${value}${RESET}`;
}

function formatSeverityBadge(severity: RuleSeverity): string {
  return colorize(severity, severity.toUpperCase().padEnd(8, " "));
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatClassificationLabel(value: string): string {
  return value.replace(/-/g, " ");
}

export function formatCliReport(report: AuditReport): string {
  const lines: string[] = [];

  lines.push("AI Guard Security Audit");
  lines.push(`Target: ${report.targetPath}`);
  lines.push(
    `Issues: ${report.totals.totalIssues} | Files scanned: ${report.totals.scannedFiles}/${report.totals.discoveredFiles} | Data read: ${formatBytes(report.totals.bytesRead)} | Time: ${report.totals.elapsedMs} ms`
  );
  lines.push(
    `Severity: ${colorize("critical", `critical ${report.severityBreakdown.critical}`)}  ${colorize("high", `high ${report.severityBreakdown.high}`)}  ${colorize("medium", `medium ${report.severityBreakdown.medium}`)}  ${colorize("low", `low ${report.severityBreakdown.low}`)}`
  );
  lines.push(
    `Actionability: actionable ${report.actionableSummary.actionableIssues} | likely non-actionable ${report.actionableSummary.likelyNonActionableIssues}`
  );
  lines.push(
    `Context: production code ${report.classificationBreakdown["production-code"]} | tests ${report.classificationBreakdown["test-fixture"]} | rule definitions ${report.classificationBreakdown["rule-definition"]} | benchmarks ${report.classificationBreakdown.benchmark} | other ${report.classificationBreakdown.other}`
  );
  if (report.delta) {
    lines.push(
      `Delta: new ${report.delta.newIssueCount} | resolved ${report.delta.resolvedIssueCount} | unchanged ${report.delta.unchangedIssueCount} | new high/critical ${report.delta.newHighOrCriticalCount}`
    );
  }
  lines.push("");

  if (report.issues.length === 0) {
    lines.push("No issues found.");
    return lines.join("\n");
  }

  const actionableIssues = report.issues.filter((issue) => issue.actionable);
  if (actionableIssues.length > 0) {
    lines.push("Top actionable findings:");
    for (const issue of actionableIssues.slice(0, 5)) {
      lines.push(
        `  - ${issue.severity.toUpperCase()} ${issue.filePath}:${issue.line}:${issue.column} | ${issue.ruleName}`
      );
      lines.push(`    Why: ${issue.classificationReason}`);
      lines.push(`    Fix: ${issue.fixSuggestion}`);
    }
    lines.push("");
  } else {
    lines.push("No immediately actionable findings detected in production code paths.");
    lines.push("Findings appear to be concentrated in tests, fixtures, rule definitions, or benchmark files.");
    lines.push("");
  }

  lines.push("Detailed findings:");

  for (const issue of report.issues) {
    lines.push(
      `${formatSeverityBadge(issue.severity)} ${issue.filePath}:${issue.line}:${issue.column}`
    );
    lines.push(`  ${issue.ruleName}`);
    lines.push(`  ${issue.message}`);
    lines.push(
      `  Classification: ${formatClassificationLabel(issue.classification)} (${issue.actionable ? "actionable" : "likely non-actionable"})`
    );
    lines.push(`  Why: ${issue.classificationReason}`);
    lines.push(`  Fix: ${issue.fixSuggestion}`);
    lines.push(`  Evidence: ${issue.excerpt}`);
    lines.push("");
  }

  return lines.join("\n");
}
