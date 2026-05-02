import { performance } from "node:perf_hooks";
import { resolve } from "node:path";
import { runScanEngine } from "../core/scanner-engine";
import type { Logger } from "../logging/logger";

type BenchmarkSummary = {
  minMs: number;
  maxMs: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
};

function parseIterations(raw: string | undefined): number {
  if (!raw) {
    return 5;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 50) {
    throw new Error("iterations must be an integer between 1 and 50");
  }
  return parsed;
}

function percentile(sorted: number[], ratio: number): number {
  const index = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * ratio)));
  return sorted[index] ?? 0;
}

function summarize(samples: number[]): BenchmarkSummary {
  const sorted = [...samples].sort((a, b) => a - b);
  const total = sorted.reduce((acc, value) => acc + value, 0);
  return {
    minMs: sorted[0] ?? 0,
    maxMs: sorted[sorted.length - 1] ?? 0,
    avgMs: total / sorted.length,
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
  };
}

const silentLogger: Logger = {
  debug(): void {},
  info(): void {},
  warn(): void {},
  error(): void {},
};

async function main(argv: string[]): Promise<void> {
  const targetPath = argv[2] ? resolve(argv[2]) : resolve("src");
  const iterations = parseIterations(argv[3]);

  const samples: number[] = [];
  let lastReport = await runScanEngine(targetPath, silentLogger);

  for (let index = 0; index < iterations; index += 1) {
    const start = performance.now();
    lastReport = await runScanEngine(targetPath, silentLogger);
    const elapsed = performance.now() - start;
    samples.push(elapsed);
  }

  const result = summarize(samples);
  const payload = {
    targetPath,
    iterations,
    metrics: {
      minMs: Number(result.minMs.toFixed(2)),
      maxMs: Number(result.maxMs.toFixed(2)),
      avgMs: Number(result.avgMs.toFixed(2)),
      p50Ms: Number(result.p50Ms.toFixed(2)),
      p95Ms: Number(result.p95Ms.toFixed(2)),
    },
    scan: {
      discoveredFiles: lastReport.discoveredFiles,
      scannedFiles: lastReport.scannedFiles,
      skippedUnsupportedFiles: lastReport.skippedUnsupportedFiles,
      skippedLargeFiles: lastReport.skippedLargeFiles,
      failedFiles: lastReport.failedFiles,
      findings: lastReport.findings.length,
      bytesRead: lastReport.bytesRead,
    },
  };

  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
}

main(process.argv).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown benchmark error";
  process.stderr.write(`Benchmark failed: ${message}\n`);
  process.exit(1);
});
