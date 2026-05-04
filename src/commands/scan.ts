import { readFile } from "node:fs/promises";
import { runScanEngine, type ScanReport } from "../core/scanner-engine";
import { AppError } from "../errors";
import { normalizeFindingPaths, resolveScanTarget } from "../integration/scan-target";
import type { Logger } from "../logging/logger";
import { formatCliReport } from "../reporting/cli-formatter";
import { computeReportDelta } from "../reporting/delta";
import { createAuditReport } from "../reporting/schema";
import type { AuditReport } from "../reporting/schema";
import { writeHtmlReport, writeJsonReport, writeSarifReport } from "../reporting/writer";

type ScanCommandOptions = {
  html?: string;
  json?: string;
  sarif?: string;
  baseline?: string;
  ciDelta?: boolean;
  ref?: string;
  subdir?: string;
  githubTokenEnv?: string;
  githubToken?: string;
};

async function readBaselineReport(path: string): Promise<AuditReport> {
  const raw = await readFile(path, "utf8");
  const parsed = JSON.parse(raw) as AuditReport;
  if (!Array.isArray(parsed.issues)) {
    throw new AppError("INVALID_CONFIG", `Invalid baseline report: ${path}`, 2);
  }
  return parsed;
}

export async function runScanCommand(
  targetPath: string,
  logger: Logger,
  options: ScanCommandOptions = {}
): Promise<void> {
  const start = performance.now();
  const resolvedTarget = await resolveScanTarget(targetPath, logger, {
    ref: options.ref,
    subdir: options.subdir,
    githubTokenEnv: options.githubTokenEnv,
    githubToken: options.githubToken,
  });

  logger.info(`Starting scan: ${resolvedTarget.displayTarget}`);

  try {
    const summary = await runScanEngine(resolvedTarget.scanPath, logger);
    const elapsedMs = Math.round(performance.now() - start);

    if (summary.discoveredFiles === 0) {
      throw new AppError(
        "EMPTY_TARGET",
        `No files found to scan in: ${resolvedTarget.displayTarget}`,
        2,
        "By default AI Guard scans .js and .ts files. Check your target path or use --subdir."
      );
    }

    logger.debug(
      `Scanned ${summary.scannedFiles} supported files (${summary.bytesRead} bytes read) from ${resolvedTarget.displayTarget}`
    );

    const normalizedSummary: ScanReport = {
      ...summary,
      targetPath: resolvedTarget.displayTarget,
      findings: normalizeFindingPaths(summary.findings, resolvedTarget.scanPath),
    };

    const report = createAuditReport(normalizedSummary, elapsedMs);

    if (options.baseline) {
      const baseline = await readBaselineReport(options.baseline);
      report.delta = computeReportDelta(report, baseline);
    }

    process.stdout.write(`${formatCliReport(report)}\n`);

    if (options.ciDelta) {
      if (!report.delta) {
        throw new AppError(
          "INVALID_CONFIG",
          "--ci-delta requires --baseline <report.json>",
          2,
          "Provide a baseline report generated with --json"
        );
      }
      if (report.delta.newHighOrCriticalCount > 0) {
        throw new AppError(
          "QUALITY_GATE_FAILED",
          `CI delta gate failed: ${report.delta.newHighOrCriticalCount} new high/critical issue(s) detected`,
          1
        );
      }
    }

    if (options.html) {
      const htmlPath = await writeHtmlReport(options.html, report);
      logger.info(`HTML report written to ${htmlPath}`);
    }
    if (options.json) {
      const jsonPath = await writeJsonReport(options.json, report);
      logger.info(`JSON report written to ${jsonPath}`);
    }
    if (options.sarif) {
      const sarifPath = await writeSarifReport(options.sarif, report);
      logger.info(`SARIF report written to ${sarifPath}`);
    }

    logger.info("Scan completed successfully");
  } finally {
    await resolvedTarget.cleanup();
  }
}
