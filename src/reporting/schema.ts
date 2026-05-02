import type { ScanReport } from "../core/scanner-engine";
import type { Finding, RuleSeverity } from "../rules/types";

export type SeverityBreakdown = Record<RuleSeverity, number>;

export type IssueClassification =
  | "production-code"
  | "test-fixture"
  | "rule-definition"
  | "benchmark"
  | "other";

export type ClassificationBreakdown = Record<IssueClassification, number>;

export type ReportIssue = Finding & {
  issueKey: string;
  classification: IssueClassification;
  actionable: boolean;
  classificationReason: string;
};

export type ReportIssueGroup = {
  key: string;
  title: string;
  severity: RuleSeverity;
  issues: ReportIssue[];
};

export type ReportDelta = {
  baselineIssueCount: number;
  currentIssueCount: number;
  newIssueCount: number;
  resolvedIssueCount: number;
  unchangedIssueCount: number;
  newHighOrCriticalCount: number;
};

export type AuditReport = {
  generatedAt: string;
  targetPath: string;
  totals: {
    totalIssues: number;
    discoveredFiles: number;
    scannedFiles: number;
    skippedUnsupportedFiles: number;
    skippedLargeFiles: number;
    failedFiles: number;
    bytesRead: number;
    elapsedMs: number;
  };
  severityBreakdown: SeverityBreakdown;
  classificationBreakdown: ClassificationBreakdown;
  actionableSummary: {
    actionableIssues: number;
    likelyNonActionableIssues: number;
  };
  issues: ReportIssue[];
  groups: ReportIssueGroup[];
  delta?: ReportDelta;
};

const SEVERITY_ORDER: RuleSeverity[] = ["critical", "high", "medium", "low"];

function compareSeverity(left: RuleSeverity, right: RuleSeverity): number {
  return SEVERITY_ORDER.indexOf(left) - SEVERITY_ORDER.indexOf(right);
}

function buildSeverityBreakdown(issues: readonly Finding[]): SeverityBreakdown {
  const breakdown: SeverityBreakdown = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
  };

  for (const issue of issues) {
    breakdown[issue.severity] += 1;
  }

  return breakdown;
}

function buildGroups(issues: readonly ReportIssue[]): ReportIssueGroup[] {
  const grouped = new Map<string, ReportIssueGroup>();

  for (const issue of issues) {
    const key = `${issue.category}:${issue.ruleId}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.issues.push(issue);
      continue;
    }

    grouped.set(key, {
      key,
      title: issue.ruleName,
      severity: issue.severity,
      issues: [issue],
    });
  }

  return Array.from(grouped.values()).sort((left, right) => {
    const severityDiff = compareSeverity(left.severity, right.severity);
    if (severityDiff !== 0) {
      return severityDiff;
    }
    return left.title.localeCompare(right.title);
  });
}

function buildIssueKey(issue: Finding): string {
  return `${issue.filePath}:${issue.line}:${issue.column}:${issue.ruleId}`;
}

function normalizePath(path: string): string {
  return path.replace(/\\/g, "/").toLowerCase();
}

function classifyIssue(filePath: string): {
  classification: IssueClassification;
  actionable: boolean;
  classificationReason: string;
} {
  const normalized = normalizePath(filePath);

  if (
    normalized.startsWith("tests/") ||
    normalized.includes("/tests/") ||
    normalized.includes(".test.")
  ) {
    if (normalized.includes("fixtures/vulnerable")) {
      return {
        classification: "test-fixture",
        actionable: false,
        classificationReason:
          "Detected in a vulnerable test fixture used for scanner validation.",
      };
    }

    return {
      classification: "test-fixture",
      actionable: false,
      classificationReason:
        "Detected in test code or assertions that intentionally contain risky patterns.",
    };
  }

  if (normalized.startsWith("rules/plugins/") || normalized.includes("/rules/plugins/")) {
    return {
      classification: "rule-definition",
      actionable: false,
      classificationReason:
        "Detected in scanner rule source or metadata, which can self-match pattern definitions.",
    };
  }

  if (normalized.startsWith("benchmarks/") || normalized.includes("/benchmarks/")) {
    return {
      classification: "benchmark",
      actionable: false,
      classificationReason:
        "Detected in benchmark/synthetic workload code, not primary production execution paths.",
    };
  }

  if (normalized.startsWith("src/") || normalized.includes("/src/")) {
    return {
      classification: "production-code",
      actionable: true,
      classificationReason:
        "Detected in production application code and should be triaged for remediation.",
    };
  }

  return {
    classification: "other",
    actionable: true,
    classificationReason:
      "Detected in a non-test file path. Review to confirm whether this is part of deployable code.",
  };
}

function buildClassificationBreakdown(
  issues: readonly ReportIssue[]
): ClassificationBreakdown {
  const breakdown: ClassificationBreakdown = {
    "production-code": 0,
    "test-fixture": 0,
    "rule-definition": 0,
    benchmark: 0,
    other: 0,
  };

  for (const issue of issues) {
    breakdown[issue.classification] += 1;
  }

  return breakdown;
}

export function createAuditReport(scanReport: ScanReport, elapsedMs: number): AuditReport {
  const issues: ReportIssue[] = [...scanReport.findings]
    .sort((left, right) => {
    if (left.filePath !== right.filePath) {
      return left.filePath.localeCompare(right.filePath);
    }
    if (left.line !== right.line) {
      return left.line - right.line;
    }
    if (left.column !== right.column) {
      return left.column - right.column;
    }
    return left.ruleId.localeCompare(right.ruleId);
    })
    .map((issue) => {
      const classification = classifyIssue(issue.filePath);
      return {
        ...issue,
        issueKey: buildIssueKey(issue),
        classification: classification.classification,
        actionable: classification.actionable,
        classificationReason: classification.classificationReason,
      };
    });

  const classificationBreakdown = buildClassificationBreakdown(issues);
  const actionableIssues = issues.filter((issue) => issue.actionable).length;

  return {
    generatedAt: new Date().toISOString(),
    targetPath: scanReport.targetPath,
    totals: {
      totalIssues: issues.length,
      discoveredFiles: scanReport.discoveredFiles,
      scannedFiles: scanReport.scannedFiles,
      skippedUnsupportedFiles: scanReport.skippedUnsupportedFiles,
      skippedLargeFiles: scanReport.skippedLargeFiles,
      failedFiles: scanReport.failedFiles,
      bytesRead: scanReport.bytesRead,
      elapsedMs,
    },
    severityBreakdown: buildSeverityBreakdown(issues),
    classificationBreakdown,
    actionableSummary: {
      actionableIssues,
      likelyNonActionableIssues: issues.length - actionableIssues,
    },
    issues,
    groups: buildGroups(issues),
  };
}
