import type { Logger } from "../logging/logger";
import type { Finding } from "../rules/types";
import {
  runStaticWorkerOrchestrator,
  type StaticWorkerMetrics,
} from "./static-worker-orchestrator";

export type ScanEngineOptions = {
  maxConcurrency?: number;
  maxFileBytes?: number;
  maxQueueSize?: number;
  retryLimit?: number;
  cacheEntries?: number;
};

export type ScanReport = {
  targetPath: string;
  discoveredFiles: number;
  scannedFiles: number;
  skippedUnsupportedFiles: number;
  skippedLargeFiles: number;
  failedFiles: number;
  bytesRead: number;
  findings: Finding[];
  workerMetrics?: StaticWorkerMetrics;
};

export async function runScanEngine(
  targetPath: string,
  logger: Logger,
  options: ScanEngineOptions = {}
): Promise<ScanReport> {
  const report = await runStaticWorkerOrchestrator(targetPath, logger, {
    workerCount: options.maxConcurrency,
    maxFileBytes: options.maxFileBytes,
    maxQueueSize: options.maxQueueSize,
    retryLimit: options.retryLimit,
    cacheEntries: options.cacheEntries,
  });

  logger.debug(
    `Scan complete for ${report.targetPath}: discovered=${report.discoveredFiles} scanned=${report.scannedFiles} findings=${report.findings.length}`
  );

  return {
    targetPath: report.targetPath,
    discoveredFiles: report.discoveredFiles,
    scannedFiles: report.scannedFiles,
    skippedUnsupportedFiles: report.skippedUnsupportedFiles,
    skippedLargeFiles: report.skippedLargeFiles,
    failedFiles: report.failedFiles,
    bytesRead: report.bytesRead,
    findings: report.findings,
    workerMetrics: report.metrics,
  };
}
