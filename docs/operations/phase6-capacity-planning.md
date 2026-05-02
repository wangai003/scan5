# Phase 6 Capacity Planning and Load Results

## Scope

This document covers production scaling architecture for:

- Queue-based static scan workers
- Runtime event pipeline with retries and dead-letter handling
- Horizontal scaling and partition strategy
- Service-level objectives (SLOs)

## Components

### Static Scan Worker Orchestration

Implemented in:

- src/core/static-worker-orchestrator.ts
- src/core/scan-cache.ts

Behavior:

- Bounded partition queues with worker pools
- Partitioning by file path hash
- Retries for transient failures
- Dead-letter accounting for exhausted retries
- Caching by content hash + rule-pack version

### Runtime Event Pipeline

Implemented in:

- src/sdk/runtime-event-pipeline.ts
- integrated via src/sdk/dynamic-evaluator.ts

Behavior:

- Bounded per-partition queues
- Retry with incremental delay
- Dead-letter callback for exhausted retries
- Backpressure rejection when queue is full
- Partitioning by request id / partition key

## Horizontal Scaling and Partition Strategy

### Static Plane

Partition key:

- file path hash modulo worker count

Why:

- Deterministic worker assignment
- Better cache locality for repeated paths
- No shared mutable queue growth beyond configured limits

Scale knobs:

- workerCount
- maxQueueSize (per partition)
- retryLimit
- cacheEntries

### Runtime Plane

Partition key:

- event partition key (request id) hash modulo worker count

Why:

- Preserves in-order processing within a partition key
- Parallelism across independent keys
- Natural horizontal sharding compatibility

Scale knobs:

- workerCount
- maxQueueSize
- maxRetries
- retryBaseDelayMs

## SLOs

SLO definitions used in benchmark and tests:

- Static throughput >= 50 files/sec
- Static p95 file latency <= 100 ms
- Runtime event success rate >= 99%
- Runtime retry rate <= 20%

Memory safety guardrails:

- Queue depth must remain <= maxQueueSize
- Backpressure rejects additional runtime events when full
- Static producer blocks on full queue (bounded growth)

## Load Test Results

Command:

- npm run benchmark:phase6

Sample run (2026-05-01):

- static throughput files/sec: 5632.35
- static p95 file latency ms: 6.08
- static cache hit rate: 99.6%
- static peak queue depth: 31
- runtime success rate: 100%
- runtime retry rate: 0.3%
- runtime dead letters: 0
- runtime backpressure rejects: 0

SLO status:

- static throughput: PASS
- static latency: PASS
- runtime success rate: PASS
- runtime retry rate: PASS

## Capacity Estimation

Baseline empirical values from benchmark:

- static worker throughput per node exceeds SLO by large margin
- runtime event pipeline latency and reliability are above target

Conservative planning model:

1. Define expected peak files per minute per tenant/repo.
2. Size workerCount so baseline throughput is at least 2x expected peak.
3. Size maxQueueSize for short bursts (30-60s) while respecting memory budget.
4. Set retry limits to avoid retry storms (recommended: 2).
5. Track dead-letter rate and backpressure reject rate; alert if non-zero sustained.

Example:

- expected peak static load: 1200 files/sec
- measured single-node baseline: 5632 files/sec
- headroom: 4.69x
- recommended initial replicas: 1 for baseline, 2 for HA

## Operational Metrics to Monitor

Static workers:

- scannedFiles
- throughputFilesPerSec
- p95FileLatencyMs
- peakQueuedTasks
- retries
- deadLetters
- cacheHitRate

Runtime pipeline:

- enqueued
- processed
- retries
- deadLetters
- backpressureRejects
- peakQueueDepth

## Alert Thresholds (Initial)

- deadLetters > 0 for 5 minutes
- backpressureRejects > 0 for 5 minutes
- runtime success rate < 99%
- static p95 file latency > 100 ms sustained
- cache hit rate < 50% for content-heavy repos (investigate rule-pack churn)
