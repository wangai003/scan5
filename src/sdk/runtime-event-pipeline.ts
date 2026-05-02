import type {
  RuntimeEvent,
  RuntimeEventPipelineConfig,
  RuntimeEventPipelineMetrics,
} from "./types";

type QueueItem = RuntimeEvent;

class BoundedQueue<T> {
  private queue: T[] = [];
  private waitingConsumers: ((value: T | undefined) => void)[] = [];
  private closed = false;
  peakDepth = 0;

  constructor(private readonly capacity: number) {}

  push(item: T): boolean {
    if (this.closed) {
      return false;
    }
    if (this.queue.length >= this.capacity) {
      return false;
    }

    const consumer = this.waitingConsumers.shift();
    if (consumer) {
      consumer(item);
      return true;
    }

    this.queue.push(item);
    this.peakDepth = Math.max(this.peakDepth, this.queue.length);
    return true;
  }

  async pop(): Promise<T | undefined> {
    if (this.queue.length > 0) {
      return this.queue.shift();
    }

    if (this.closed) {
      return undefined;
    }

    return new Promise<T | undefined>((resolve) => {
      this.waitingConsumers.push(resolve);
    });
  }

  close(): void {
    this.closed = true;
    while (this.waitingConsumers.length > 0) {
      const consumer = this.waitingConsumers.shift();
      consumer?.(undefined);
    }
  }
}

/**
 * Resilient runtime event pipeline with bounded memory and retry semantics.
 */
export class RuntimeEventPipeline {
  private readonly workerCount: number;
  private readonly maxQueueSize: number;
  private readonly maxRetries: number;
  private readonly retryBaseDelayMs: number;
  private readonly queues: BoundedQueue<QueueItem>[];
  private readonly metrics: RuntimeEventPipelineMetrics;

  constructor(
    private readonly processor: (event: RuntimeEvent) => Promise<void>,
    private readonly config: RuntimeEventPipelineConfig = {}
  ) {
    this.workerCount = Math.max(1, Math.floor(config.workerCount ?? 4));
    this.maxQueueSize = Math.max(1, config.maxQueueSize ?? 1000);
    this.maxRetries = Math.max(0, config.maxRetries ?? 2);
    this.retryBaseDelayMs = Math.max(0, config.retryBaseDelayMs ?? 5);
    this.queues = Array.from({ length: this.workerCount }, () => new BoundedQueue<QueueItem>(this.maxQueueSize));
    this.metrics = {
      workerCount: this.workerCount,
      maxQueueSize: this.maxQueueSize,
      peakQueueDepth: 0,
      enqueued: 0,
      processed: 0,
      retries: 0,
      deadLetters: 0,
      backpressureRejects: 0,
    };
  }

  enqueue(event: Omit<RuntimeEvent, "attempt">): boolean {
    const queueIndex = partitionFor(event.partitionKey, this.workerCount);
    const accepted = this.queues[queueIndex]?.push({ ...event, attempt: 0 }) ?? false;
    if (!accepted) {
      this.metrics.backpressureRejects += 1;
      return false;
    }

    this.metrics.enqueued += 1;
    this.metrics.peakQueueDepth = Math.max(
      this.metrics.peakQueueDepth,
      ...this.queues.map((queue) => queue.peakDepth)
    );
    return true;
  }

  async startAndDrain(): Promise<void> {
    const workers = this.queues.map((queue) => this.runWorker(queue));
    for (const queue of this.queues) {
      queue.close();
    }
    await Promise.all(workers);
  }

  getMetrics(): RuntimeEventPipelineMetrics {
    return { ...this.metrics };
  }

  private async runWorker(queue: BoundedQueue<QueueItem>): Promise<void> {
    while (true) {
      const event = await queue.pop();
      if (!event) {
        return;
      }
      await this.processWithRetry(event);
    }
  }

  private async processWithRetry(event: RuntimeEvent): Promise<void> {
    try {
      await this.processor(event);
      this.metrics.processed += 1;
    } catch (error) {
      if (event.attempt < this.maxRetries) {
        this.metrics.retries += 1;
        await delay(this.retryBaseDelayMs * (event.attempt + 1));
        await this.processWithRetry({ ...event, attempt: event.attempt + 1 });
        return;
      }

      this.metrics.deadLetters += 1;
      const handlerError = error instanceof Error ? error : new Error(String(error));
      if (this.config.onDeadLetter) {
        try {
          await this.config.onDeadLetter(event, handlerError);
        } catch {
          // Dead-letter handler failures are intentionally ignored.
        }
      }
    }
  }
}

function partitionFor(key: string, partitions: number): number {
  let hash = 2166136261;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % partitions;
}

function delay(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
