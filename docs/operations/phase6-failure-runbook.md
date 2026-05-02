# Phase 6 Failure Modes and Runbook

## Purpose

This runbook documents failure modes for queue-based static scanning and runtime event processing, including triage and mitigation steps.

## Static Worker Queue Failure Modes

### 1. Queue Saturation / Backpressure

Symptoms:

- Producer waits frequently on partition queues
- Throughput drops
- Peak queue depth is near maxQueueSize

Checks:

1. Inspect worker metrics: peakQueuedTasks, throughputFilesPerSec.
2. Confirm workerCount and maxQueueSize configuration.
3. Check if one partition is hot (path skew).

Mitigations:

1. Increase workerCount.
2. Increase maxQueueSize within memory budget.
3. Rebalance scan workload across nodes/repos.
4. Reduce retryLimit if retries are causing queue occupancy.

### 2. Dead-Letter Growth

Symptoms:

- deadLetters increasing in static worker metrics
- failedFiles increases

Checks:

1. Inspect warning logs for specific file paths.
2. Validate file access permissions and file system health.
3. Check for recurring malformed or inaccessible files.

Mitigations:

1. Fix file permission/path issues.
2. Exclude pathological directories via scan target controls.
3. Temporarily lower concurrency if storage is saturated.
4. Re-run failed subset after remediation.

### 3. Cache Ineffectiveness

Symptoms:

- cacheHits near zero with repeated content expected
- scan CPU usage unexpectedly high

Checks:

1. Verify rule-pack version stability.
2. Confirm workload actually has repeated content.
3. Inspect cacheEntries sizing.

Mitigations:

1. Increase cacheEntries.
2. Stabilize plugin/rule version churn.
3. Keep content normalization consistent.

## Runtime Event Pipeline Failure Modes

### 1. Backpressure Rejects

Symptoms:

- backpressureRejects > 0
- Enqueue calls returning false

Checks:

1. Compare enqueued vs processed rates.
2. Inspect peakQueueDepth relative to maxQueueSize.
3. Identify hot partition keys.

Mitigations:

1. Increase workerCount.
2. Increase maxQueueSize within memory envelope.
3. Adjust partition keys to reduce skew.
4. Reduce event volume with sampling upstream if needed.

### 2. Retry Storms

Symptoms:

- retries spikes
- processing latency increases

Checks:

1. Inspect error type from processor.
2. Determine transient vs permanent failures.
3. Review retryBaseDelayMs and maxRetries.

Mitigations:

1. Reduce maxRetries for known permanent failures.
2. Increase retryBaseDelayMs for external dependency instability.
3. Add circuit breaker behavior around unstable downstream sinks.

### 3. Dead-Letter Increase

Symptoms:

- deadLetters > 0
- onDeadLetter callback invoked frequently

Checks:

1. Review dead-letter payload and error class.
2. Confirm downstream API credentials/timeouts.
3. Correlate with deployment/config changes.

Mitigations:

1. Restore downstream availability.
2. Replay dead-letter events once downstream recovers.
3. Tighten validation upstream to reject malformed events early.

## Memory Growth Guardrails

Design guarantees:

- Static queues are bounded by maxQueueSize per partition.
- Runtime queues are bounded by maxQueueSize per worker queue.
- Backpressure prevents unbounded enqueue growth.

Operational checks:

1. Verify peak queue depth remains <= configured maxQueueSize.
2. Track process RSS under sustained load tests.
3. Alert on sustained queue saturation before memory pressure occurs.

## Escalation Path

1. On-call engineer validates metrics and logs.
2. Apply short-term mitigation (scale workers/queue size).
3. If unresolved in 30 minutes, escalate to platform owner.
4. Post-incident action items:
   - root cause
   - config changes
   - test coverage additions

## Verification Commands

- Build and tests:
  - npm run build
  - npm test

- Phase 6 load benchmark:
  - npm run benchmark:phase6

- Optional static benchmark:
  - npm run benchmark -- ./src 10
