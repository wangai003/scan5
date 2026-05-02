import type { AuditReport } from "./schema";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function severityClass(severity: string): string {
  return `severity-${severity}`;
}

function formatClassificationLabel(value: string): string {
  return value.replace(/-/g, " ");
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

function buildRecommendedSteps(report: AuditReport): string[] {
  if (report.actionableSummary.actionableIssues === 0) {
    return [
      "Limit scans to deployable directories only (for example src/core, src/sdk, src/commands).",
      "Exclude test, fixture, and benchmark paths when generating compliance or release reports.",
      "Keep this report as a baseline and alert only when new production-code issues appear.",
    ];
  }

  return [
    "Start with critical and high findings in production-code paths.",
    "Apply the suggested fixes and re-run the scan to confirm reductions.",
    "Enable baseline delta gating in CI to prevent regressions.",
  ];
}

export function generateHtmlReport(report: AuditReport): string {
  const actionableIssues = report.issues.filter((issue) => issue.actionable).slice(0, 5);
  const recommendedSteps = buildRecommendedSteps(report);

  const topActionableList = actionableIssues.length
    ? `<ol class="action-list">${actionableIssues
        .map(
          (issue) =>
            `<li>
              <span class="severity-pill ${severityClass(issue.severity)}">${escapeHtml(issue.severity.toUpperCase())}</span>
              <span class="action-path">${escapeHtml(issue.filePath)}:${issue.line}:${issue.column}</span>
              <div class="action-title">${escapeHtml(issue.ruleName)}</div>
              <div class="action-why">${escapeHtml(issue.classificationReason)}</div>
            </li>`
        )
        .join("")}</ol>`
    : '<p class="meta">No immediately actionable findings were detected in production code paths for this scan.</p>';

  const groups = report.groups
    .map((group) => {
      const issues = group.issues
        .map(
          (issue) => `
            <article class="issue-row">
              <div class="issue-head">
                <span class="severity-pill ${severityClass(issue.severity)}">${escapeHtml(issue.severity.toUpperCase())}</span>
                <span class="location">${escapeHtml(issue.filePath)}:${issue.line}:${issue.column}</span>
                <span class="confidence">Confidence ${(issue.confidence * 100).toFixed(0)}%</span>
              </div>
              <p class="issue-message">${escapeHtml(issue.message)}</p>
              <p class="issue-context"><strong>What this means:</strong> ${escapeHtml(issue.classificationReason)}</p>
              <p class="issue-context"><strong>Actionability:</strong> ${issue.actionable ? "Actionable now" : "Likely non-actionable"} (${escapeHtml(formatClassificationLabel(issue.classification))})</p>
              <p class="issue-fix"><strong>Fix:</strong> ${escapeHtml(issue.fixSuggestion)}</p>
              <pre class="issue-excerpt">${escapeHtml(issue.excerpt)}</pre>
            </article>`
        )
        .join("");

      return `
        <section class="group-card">
          <div class="group-header">
            <div>
              <div class="eyebrow">${escapeHtml(group.key)}</div>
              <h2>${escapeHtml(group.title)}</h2>
            </div>
            <span class="severity-pill ${severityClass(group.severity)}">${escapeHtml(group.severity.toUpperCase())}</span>
          </div>
          ${issues}
        </section>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>AI Guard Audit Report</title>
    <style>
      :root {
        color-scheme: light;
        --bg: #f5f7fb;
        --panel: #ffffff;
        --ink: #112031;
        --muted: #5d6b82;
        --border: #d8e0ec;
        --critical: #c62828;
        --high: #ef6c00;
        --medium: #f9a825;
        --low: #1565c0;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        background: radial-gradient(circle at top, #ffffff, var(--bg) 50%);
        color: var(--ink);
        font: 15px/1.5 Georgia, "Iowan Old Style", "Palatino Linotype", serif;
      }
      .wrap {
        max-width: 1180px;
        margin: 0 auto;
        padding: 40px 24px 56px;
      }
      .hero {
        display: grid;
        gap: 20px;
        grid-template-columns: 1.2fr 0.8fr;
        margin-bottom: 28px;
      }
      .panel {
        background: rgba(255,255,255,0.92);
        border: 1px solid var(--border);
        border-radius: 18px;
        padding: 24px;
        box-shadow: 0 18px 50px rgba(17, 32, 49, 0.08);
      }
      .title {
        margin: 0 0 8px;
        font-size: 34px;
        line-height: 1.1;
      }
      .subtitle, .meta, .eyebrow, .confidence, .location {
        color: var(--muted);
      }
      .meta-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 14px;
      }
      .metric {
        border: 1px solid var(--border);
        border-radius: 14px;
        padding: 14px 16px;
      }
      .metric strong {
        display: block;
        font-size: 28px;
      }
      .breakdown {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 12px;
      }
      .severity-block {
        border-radius: 14px;
        padding: 14px;
        color: #fff;
      }
      .severity-critical { background: var(--critical); }
      .severity-high { background: var(--high); }
      .severity-medium { background: var(--medium); color: #3c2a00; }
      .severity-low { background: var(--low); }
      .groups {
        display: grid;
        gap: 18px;
      }
      .group-card {
        background: var(--panel);
        border: 1px solid var(--border);
        border-radius: 18px;
        padding: 24px;
        box-shadow: 0 10px 30px rgba(17, 32, 49, 0.06);
      }
      .group-header, .issue-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
      }
      .group-header h2 {
        margin: 2px 0 0;
        font-size: 24px;
      }
      .severity-pill {
        display: inline-flex;
        align-items: center;
        border-radius: 999px;
        padding: 6px 12px;
        font: 12px/1.2 ui-monospace, "SFMono-Regular", Menlo, monospace;
        letter-spacing: 0.08em;
      }
      .severity-pill.severity-critical { background: rgba(198, 40, 40, 0.12); color: var(--critical); }
      .severity-pill.severity-high { background: rgba(239, 108, 0, 0.14); color: var(--high); }
      .severity-pill.severity-medium { background: rgba(249, 168, 37, 0.18); color: #946200; }
      .severity-pill.severity-low { background: rgba(21, 101, 192, 0.12); color: var(--low); }
      .issue-row {
        border-top: 1px solid var(--border);
        padding-top: 16px;
        margin-top: 16px;
      }
      .issue-message, .issue-fix {
        margin: 10px 0 0;
      }
      .issue-context {
        margin: 10px 0 0;
        color: #2e3f55;
      }
      .exec-grid {
        display: grid;
        gap: 14px;
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
      .exec-card {
        border: 1px solid var(--border);
        border-radius: 14px;
        padding: 14px 16px;
        background: #f9fbff;
      }
      .exec-card strong {
        display: block;
        font-size: 24px;
        color: var(--ink);
      }
      .action-list {
        margin: 0;
        padding-left: 20px;
        display: grid;
        gap: 12px;
      }
      .action-list li {
        background: #f9fbff;
        border: 1px solid var(--border);
        border-radius: 12px;
        padding: 10px 12px;
      }
      .action-path {
        margin-left: 6px;
        color: var(--muted);
        font: 12px/1.2 ui-monospace, "SFMono-Regular", Menlo, monospace;
      }
      .action-title {
        margin-top: 8px;
        font-weight: 600;
      }
      .action-why {
        margin-top: 6px;
        color: var(--muted);
      }
      .step-list {
        margin: 0;
        padding-left: 20px;
        display: grid;
        gap: 8px;
      }
      .issue-excerpt {
        margin: 14px 0 0;
        overflow-x: auto;
        background: #f7f9fc;
        border: 1px solid var(--border);
        border-radius: 12px;
        padding: 12px 14px;
        font: 13px/1.5 ui-monospace, "SFMono-Regular", Menlo, monospace;
        white-space: pre-wrap;
      }
      @media (max-width: 900px) {
        .hero, .breakdown, .meta-grid, .exec-grid { grid-template-columns: 1fr; }
      }
    </style>
  </head>
  <body>
    <main class="wrap">
      <section class="hero">
        <div class="panel">
          <div class="eyebrow">AI Guard Security Audit</div>
          <h1 class="title">Scan Report</h1>
          <p class="subtitle">Target: ${escapeHtml(report.targetPath)}</p>
          <p class="meta">Generated ${escapeHtml(report.generatedAt)}</p>
        </div>
        <div class="panel meta-grid">
          <div class="metric"><span class="eyebrow">Total Issues</span><strong>${report.totals.totalIssues}</strong></div>
          <div class="metric"><span class="eyebrow">Scanned Files</span><strong>${report.totals.scannedFiles}</strong></div>
          <div class="metric"><span class="eyebrow">Bytes Read</span><strong>${report.totals.bytesRead}</strong></div>
          <div class="metric"><span class="eyebrow">Elapsed</span><strong>${report.totals.elapsedMs} ms</strong></div>
        </div>
      </section>

      <section class="panel" style="margin-bottom: 22px;">
        <div class="breakdown">
          <div class="severity-block severity-critical"><div class="eyebrow">Critical</div><strong>${report.severityBreakdown.critical}</strong></div>
          <div class="severity-block severity-high"><div class="eyebrow">High</div><strong>${report.severityBreakdown.high}</strong></div>
          <div class="severity-block severity-medium"><div class="eyebrow">Medium</div><strong>${report.severityBreakdown.medium}</strong></div>
          <div class="severity-block severity-low"><div class="eyebrow">Low</div><strong>${report.severityBreakdown.low}</strong></div>
        </div>
      </section>

      <section class="panel" style="margin-bottom: 22px;">
        <div class="eyebrow">Executive Summary</div>
        <h2 style="margin: 8px 0 14px;">What This Report Means</h2>
        <div class="exec-grid">
          <div class="exec-card">
            <span class="eyebrow">Actionable Issues</span>
            <strong>${report.actionableSummary.actionableIssues}</strong>
            <div class="meta">Findings in likely deployable code paths.</div>
          </div>
          <div class="exec-card">
            <span class="eyebrow">Likely Non-Actionable</span>
            <strong>${report.actionableSummary.likelyNonActionableIssues}</strong>
            <div class="meta">Findings in tests, fixtures, rule definitions, or benchmarks.</div>
          </div>
          <div class="exec-card">
            <span class="eyebrow">Data Processed</span>
            <strong>${formatBytes(report.totals.bytesRead)}</strong>
            <div class="meta">${report.totals.scannedFiles} files scanned in ${report.totals.elapsedMs} ms.</div>
          </div>
        </div>
        <div class="exec-grid" style="margin-top: 14px;">
          <div class="exec-card">
            <span class="eyebrow">Path Context</span>
            <div>Production code: <strong>${report.classificationBreakdown["production-code"]}</strong></div>
            <div>Tests/fixtures: <strong>${report.classificationBreakdown["test-fixture"]}</strong></div>
            <div>Rule definitions: <strong>${report.classificationBreakdown["rule-definition"]}</strong></div>
            <div>Benchmarks: <strong>${report.classificationBreakdown.benchmark}</strong></div>
            <div>Other: <strong>${report.classificationBreakdown.other}</strong></div>
          </div>
          <div class="exec-card" style="grid-column: span 2;">
            <span class="eyebrow">Top Actionable Findings</span>
            ${topActionableList}
          </div>
        </div>
      </section>

      <section class="panel" style="margin-bottom: 22px;">
        <div class="eyebrow">Recommended Next Steps</div>
        <h2 style="margin: 8px 0 14px;">What To Do Next</h2>
        <ol class="step-list">
          ${recommendedSteps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}
        </ol>
      </section>

      <section class="groups">${groups || '<section class="group-card"><h2>No issues found</h2><p class="meta">The scan completed without findings.</p></section>'}</section>
    </main>
  </body>
</html>`;
}
