import { availableParallelism } from "node:os";
import { performance } from "node:perf_hooks";
import { createDefaultFileFilter } from "./file-filter";
import { createFileReader } from "./file-reader";
import { createTraversal } from "./file-traversal";
import { ScanCache } from "./scan-cache";
import type { Logger } from "../logging/logger";
import { loadRules, getRulePackVersion } from "../rules/loader";
import { RuleEngine } from "../rules/rule-engine";
import type { Finding } from "../rules/types";

const DEFAULT_WORKER_COUNT = Math.max(4, Math.min(64, availableParallelism() * 2));
const DEFAULT_MAX_FILE_BYTES = 1_048_576;

export type StaticWorkerOptions = {
  workerCount?: number;
  maxFileBytes?: number;
  maxQueueSize?: number;
  retryLimit?: number;
  cacheEntries?: number;
};

export type StaticWorkerMetrics = {
  workerCount: number;
  maxQueueSize: number;
  peakQueuedTasks: number;
  retries: number;
  deadLetters: number;
  cacheHits: number;
  cacheMisses: number;
  throughputFilesPerSec: number;
  p95FileLatencyMs: number;
};

export type StaticWorkerReport = {
  targetPath: string;
  discoveredFiles: number;
  scannedFiles: number;
  skippedUnsupportedFiles: number;
  skippedLargeFiles: number;
  failedFiles: number;
  bytesRead: number;
  findings: Finding[];
  metrics: StaticWorkerMetrics;
};

type Task = {
  filePath: string;
  attempt: number;
};

type MutableStats = {
  scannedFiles: number;
  skippedUnsupportedFiles: number;
  skippedLargeFiles: number;
  failedFiles: number;
  bytesRead: number;
  retries: number;
  deadLetters: number;
  cacheHits: number;
  cacheMisses: number;
};

class PartitionQueue<T> {
  private queue: T[] = [];
  private resolvers: ((value: T | undefined) => void)[] = [];
  private waitingForSpace: (() => void)[] = [];
  private closed = false;
  peak = 0;

  constructor(private readonly capacity: number) {}

  async push(item: T): Promise<void> {
    while (!this.closed && this.queue.length >= this.capacity) {
      await new Promise<void>((resolve) => {
        this.waitingForSpace.push(resolve);
      });
    }

    if (this.closed) {
      return;
    }

    const resolver = this.resolvers.shift();
    if (resolver) {
      resolver(item);
      return;
    }

    this.queue.push(item);
    this.peak = Math.max(this.peak, this.queue.length);
  }

  async pop(): Promise<T | undefined> {
    if (this.queue.length > 0) {
      const item = this.queue.shift();
      const spaceResolver = this.waitingForSpace.shift();
      if (spaceResolver) {
        spaceResolver();
      }
      return item;
    }

    if (this.closed) {
      return undefined;
    }

    return new Promise<T | undefined>((resolve) => {
      this.resolvers.push(resolve);
    });
  }

  close(): void {
    this.closed = true;
    while (this.resolvers.length > 0) {
      const resolver = this.resolvers.shift();
      resolver?.(undefined);
    }
    while (this.waitingForSpace.length > 0) {
      const waiter = this.waitingForSpace.shift();
      waiter?.();
    }
  }
}

export async function runStaticWorkerOrchestrator(
  targetPath: string,
  logger: Logger,
  options: StaticWorkerOptions = {}
): Promise<StaticWorkerReport> {
  const workerCount = Math.max(1, Math.floor(options.workerCount ?? DEFAULT_WORKER_COUNT));
  const maxQueueSize = Math.max(workerCount, options.maxQueueSize ?? workerCount * 8);
  const retryLimit = Math.max(0, options.retryLimit ?? 2);
  const fileFilter = createDefaultFileFilter();
  const fileReader = createFileReader({ maxFileBytes: options.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES });
  const ruleEngine = new RuleEngine(loadRules());
  const cache = new ScanCache({ maxEntries: options.cacheEntries ?? 10_000 });
  const rulePackVersion = getRulePackVersion();
  const traversal = await createTraversal(targetPath);

  const findings: Finding[] = [];
  const fileLatencies: number[] = [];
  const stats: MutableStats = {
    scannedFiles: 0,
    skippedUnsupportedFiles: 0,
    skippedLargeFiles: 0,
    failedFiles: 0,
    bytesRead: 0,
    retries: 0,
    deadLetters: 0,
    cacheHits: 0,
    cacheMisses: 0,
  };

  const partitions = Array.from({ length: workerCount }, () => new PartitionQueue<Task>(maxQueueSize));
  const startTime = performance.now();

  const workers = partitions.map((queue, partitionId) =>
    runWorkerLoop(partitionId, queue, async (task) => {
      const fileStart = performance.now();

      if (!fileFilter.isSupported(task.filePath)) {
        stats.skippedUnsupportedFiles += 1;
        return;
      }

      try {
        const readResult = await fileReader.readText(task.filePath);
        if (readResult.kind === "skipped-large") {
          stats.skippedLargeFiles += 1;
          return;
        }

        stats.scannedFiles += 1;
        stats.bytesRead += readResult.bytesRead;

        const cached = cache.get(readResult.content, rulePackVersion, task.filePath);
        if (cached) {
          stats.cacheHits += 1;
          findings.push(...cached);
        } else {
          stats.cacheMisses += 1;
          const evaluated = ruleEngine.evaluate(task.filePath, readResult.content);
          cache.set(readResult.content, rulePackVersion, evaluated);
          findings.push(...evaluated);
        }
      } catch (error) {
        if (task.attempt < retryLimit) {
          stats.retries += 1;
          await partitions[partitionId]?.push({ filePath: task.filePath, attempt: task.attempt + 1 });
        } else {
          stats.failedFiles += 1;
          stats.deadLetters += 1;
          logger.warn(
            `Static worker dead-letter file: ${task.filePath} (${error instanceof Error ? error.message : "unknown error"})`
          );
        }
      } finally {
        fileLatencies.push(performance.now() - fileStart);
      }
    })
  );

  for await (const entry of traversal.entries) {
    const partition = partitionFor(entry.filePath, workerCount);
    await partitions[partition]?.push({ filePath: entry.filePath, attempt: 0 });
  }

  for (const queue of partitions) {
    queue.close();
  }

  await Promise.all(workers);
  const traversalSummary = await traversal.summary;
  const elapsedMs = Math.max(1, performance.now() - startTime);

  findings.sort((a, b) => {
    if (a.filePath !== b.filePath) {
      return a.filePath.localeCompare(b.filePath);
    }
    if (a.line !== b.line) {
      return a.line - b.line;
    }
    return a.ruleId.localeCompare(b.ruleId);
  });

  return {
    targetPath: traversalSummary.targetPath,
    discoveredFiles: traversalSummary.discoveredFiles,
    scannedFiles: stats.scannedFiles,
    skippedUnsupportedFiles: stats.skippedUnsupportedFiles,
    skippedLargeFiles: stats.skippedLargeFiles,
    failedFiles: stats.failedFiles,
    bytesRead: stats.bytesRead,
    findings,
    metrics: {
      workerCount,
      maxQueueSize,
      peakQueuedTasks: partitions.reduce((max, queue) => Math.max(max, queue.peak), 0),
      retries: stats.retries,
      deadLetters: stats.deadLetters,
      cacheHits: stats.cacheHits,
      cacheMisses: stats.cacheMisses,
      throughputFilesPerSec: Number(((stats.scannedFiles / elapsedMs) * 1000).toFixed(2)),
      p95FileLatencyMs: Number(p95(fileLatencies).toFixed(2)),
    },
  };
}

async function runWorkerLoop(
  _workerId: number,
  queue: PartitionQueue<Task>,
  processor: (task: Task) => Promise<void>
): Promise<void> {
  while (true) {
    const task = await queue.pop();
    if (!task) {
      return;
    }
    await processor(task);
  }
}

function partitionFor(value: string, partitions: number): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % partitions;
}

function p95(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * 0.95));
  return sorted[index] ?? 0;
}
