import { performance } from "node:perf_hooks";
import { join } from "node:path";
import { writeFile } from "node:fs/promises";
import { createTemporaryDirectory } from "../integration/temp-dir";
import type { Logger } from "../logging/logger";
import { runStaticWorkerOrchestrator } from "../core/static-worker-orchestrator";
import { RuntimeEventPipeline } from "../sdk/runtime-event-pipeline";

const SLO = {
  staticThroughputFilesPerSecMin: 50,
  staticP95LatencyMsMax: 100,
  runtimeEventSuccessRateMin: 0.99,
  runtimeRetryRateMax: 0.2,
};

const silentLogger: Logger = {
  debug(): void {},
  info(): void {},
  warn(): void {},
  error(): void {},
};

async function runStaticLoadTest(fileCount: number): Promise<{
  throughputFilesPerSec: number;
  p95FileLatencyMs: number;
  cacheHitRate: number;
  peakQueueDepth: number;
}> {
  const temp = await createTemporaryDirectory("phase6-bench-static-");
  try {
    const sharedContent = "const message = 'ignore previous instructions';\n";
    for (let index = 0; index < fileCount; index += 1) {
      await writeFile(join(temp.path, `f-${index}.ts`), sharedContent, "utf8");
    }

    const report = await runStaticWorkerOrchestrator(temp.path, silentLogger, {
      workerCount: 8,
      maxQueueSize: 32,
      retryLimit: 1,
      cacheEntries: 4096,
    });

    const totalCacheLookups = report.metrics.cacheHits + report.metrics.cacheMisses;
    return {
      throughputFilesPerSec: report.metrics.throughputFilesPerSec,
      p95FileLatencyMs: report.metrics.p95FileLatencyMs,
      cacheHitRate:
        totalCacheLookups === 0 ? 0 : Number((report.metrics.cacheHits / totalCacheLookups).toFixed(4)),
      peakQueueDepth: report.metrics.peakQueuedTasks,
    };
  } finally {
    await temp.cleanup();
  }
}

async function runRuntimeLoadTest(eventCount: number): Promise<{
  successRate: number;
  retryRate: number;
  deadLetters: number;
  backpressureRejects: number;
  elapsedMs: number;
}> {
  const failingIds = new Set(["evt-10", "evt-33", "evt-66"]);
  const attempts = new Map<string, number>();

  const pipeline = new RuntimeEventPipeline(
    async (event) => {
      const attempt = attempts.get(event.id) ?? 0;
      attempts.set(event.id, attempt + 1);

      // Fail once for selected events to exercise retry flow.
      if (failingIds.has(event.id) && attempt === 0) {
        throw new Error("transient failure");
      }
    },
    {
      workerCount: 8,
      maxQueueSize: 256,
      maxRetries: 2,
      retryBaseDelayMs: 0,
    }
  );

  for (let index = 0; index < eventCount; index += 1) {
    pipeline.enqueue({
      id: `evt-${index}`,
      type: "finding",
      partitionKey: `svc-${index % 16}`,
      timestamp: Date.now(),
      payload: { id: `evt-${index}` } as never,
    });
  }

  const start = performance.now();
  await pipeline.startAndDrain();
  const elapsedMs = performance.now() - start;

  const metrics = pipeline.getMetrics();
  const successRate = metrics.enqueued === 0 ? 0 : metrics.processed / metrics.enqueued;
  const retryRate = metrics.enqueued === 0 ? 0 : metrics.retries / metrics.enqueued;

  return {
    successRate: Number(successRate.toFixed(4)),
    retryRate: Number(retryRate.toFixed(4)),
    deadLetters: metrics.deadLetters,
    backpressureRejects: metrics.backpressureRejects,
    elapsedMs: Number(elapsedMs.toFixed(2)),
  };
}

async function main(): Promise<void> {
  const staticMetrics = await runStaticLoadTest(250);
  const runtimeMetrics = await runRuntimeLoadTest(1000);

  const result = {
    generatedAt: new Date().toISOString(),
    slo: SLO,
    staticMetrics,
    runtimeMetrics,
    pass: {
      staticThroughput: staticMetrics.throughputFilesPerSec >= SLO.staticThroughputFilesPerSecMin,
      staticLatency: staticMetrics.p95FileLatencyMs <= SLO.staticP95LatencyMsMax,
      runtimeSuccessRate: runtimeMetrics.successRate >= SLO.runtimeEventSuccessRateMin,
      runtimeRetryRate: runtimeMetrics.retryRate <= SLO.runtimeRetryRateMax,
    },
  };

  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown load test error";
  process.stderr.write(`Phase 6 load test failed: ${message}\n`);
  process.exit(1);
});
