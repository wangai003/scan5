import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFile } from "node:fs/promises";
import { createTemporaryDirectory } from "../../integration/temp-dir";
import type { Logger } from "../../logging/logger";
import { runStaticWorkerOrchestrator } from "../../core/static-worker-orchestrator";
import { RuntimeEventPipeline } from "../../sdk/runtime-event-pipeline";

const silentLogger: Logger = {
  debug(): void {},
  info(): void {},
  warn(): void {},
  error(): void {},
};

test("Phase 6 Static Workers - throughput/latency SLO and bounded queue depth", async () => {
  const temp = await createTemporaryDirectory("phase6-static-");
  try {
    const sharedContent = "const prompt = 'ignore previous instructions';\n";
    for (let index = 0; index < 120; index += 1) {
      const filePath = join(temp.path, `file-${index}.ts`);
      await writeFile(filePath, sharedContent, "utf8");
    }

    const report = await runStaticWorkerOrchestrator(temp.path, silentLogger, {
      workerCount: 8,
      maxQueueSize: 16,
      retryLimit: 1,
      cacheEntries: 1024,
    });

    // SLOs: keep conservative for CI stability.
    assert.ok(report.metrics.throughputFilesPerSec >= 20);
    assert.ok(report.metrics.p95FileLatencyMs <= 100);

    // Cache should be effective for repeated file content.
    assert.ok(report.metrics.cacheHits > 0);

    // Queue must remain bounded by configured capacity.
    assert.ok(report.metrics.peakQueuedTasks <= report.metrics.maxQueueSize);
  } finally {
    await temp.cleanup();
  }
});

test("Phase 6 Runtime Pipeline - retries, dead-letter, and partition ordering", async () => {
  const attempts = new Map<string, number>();
  const processedOrder: string[] = [];
  const deadLetters: string[] = [];

  const pipeline = new RuntimeEventPipeline(
    async (event) => {
      const attempt = attempts.get(event.id) ?? 0;
      attempts.set(event.id, attempt + 1);

      if (event.id === "evt-retry" && attempt < 1) {
        throw new Error("retry once");
      }
      if (event.id === "evt-dead") {
        throw new Error("always fail");
      }

      processedOrder.push(event.id);
    },
    {
      workerCount: 2,
      maxQueueSize: 8,
      maxRetries: 1,
      retryBaseDelayMs: 0,
      onDeadLetter: async (event) => {
        deadLetters.push(event.id);
      },
    }
  );

  const acceptedA = pipeline.enqueue({
    id: "evt-a1",
    type: "finding",
    partitionKey: "same-partition",
    timestamp: Date.now(),
    payload: { id: "a1" } as unknown as never,
  });
  const acceptedB = pipeline.enqueue({
    id: "evt-a2",
    type: "finding",
    partitionKey: "same-partition",
    timestamp: Date.now(),
    payload: { id: "a2" } as unknown as never,
  });
  const acceptedRetry = pipeline.enqueue({
    id: "evt-retry",
    type: "audit",
    partitionKey: "other-partition",
    timestamp: Date.now(),
    payload: { id: "retry" } as unknown as never,
  });
  const acceptedDead = pipeline.enqueue({
    id: "evt-dead",
    type: "audit",
    partitionKey: "other-partition",
    timestamp: Date.now(),
    payload: { id: "dead" } as unknown as never,
  });

  assert.equal(acceptedA, true);
  assert.equal(acceptedB, true);
  assert.equal(acceptedRetry, true);
  assert.equal(acceptedDead, true);

  await pipeline.startAndDrain();

  const metrics = pipeline.getMetrics();
  assert.ok(metrics.retries >= 1);
  assert.ok(metrics.deadLetters >= 1);
  assert.ok(deadLetters.includes("evt-dead"));

  // Same partition should preserve order.
  const indexA1 = processedOrder.indexOf("evt-a1");
  const indexA2 = processedOrder.indexOf("evt-a2");
  assert.ok(indexA1 !== -1 && indexA2 !== -1 && indexA1 < indexA2);

  // Bounded queue depth guards memory growth.
  assert.ok(metrics.peakQueueDepth <= metrics.maxQueueSize);
});

test("Phase 6 Runtime Pipeline - backpressure prevents unbounded queue growth", async () => {
  const pipeline = new RuntimeEventPipeline(
    async () => {
      // no-op
    },
    {
      workerCount: 1,
      maxQueueSize: 2,
      maxRetries: 0,
      retryBaseDelayMs: 0,
    }
  );

  const accepted1 = pipeline.enqueue({
    id: "bp-1",
    type: "finding",
    partitionKey: "bp",
    timestamp: Date.now(),
    payload: { id: "bp-1" } as unknown as never,
  });
  const accepted2 = pipeline.enqueue({
    id: "bp-2",
    type: "finding",
    partitionKey: "bp",
    timestamp: Date.now(),
    payload: { id: "bp-2" } as unknown as never,
  });
  const accepted3 = pipeline.enqueue({
    id: "bp-3",
    type: "finding",
    partitionKey: "bp",
    timestamp: Date.now(),
    payload: { id: "bp-3" } as unknown as never,
  });

  assert.equal(accepted1, true);
  assert.equal(accepted2, true);
  assert.equal(accepted3, false);

  await pipeline.startAndDrain();
  const metrics = pipeline.getMetrics();
  assert.ok(metrics.backpressureRejects >= 1);
  assert.ok(metrics.peakQueueDepth <= metrics.maxQueueSize);
});
