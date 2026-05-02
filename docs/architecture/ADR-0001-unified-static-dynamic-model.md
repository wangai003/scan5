# ADR-0001: Unified Static + Dynamic Scanning Model

- Status: Accepted
- Date: 2026-05-01
- Decision Owner: AI Guard Architecture
- Phase: 0 (Program Baseline and Guardrails)

## Context

AI Guard currently provides deterministic static scanning through a CLI workflow. The product target is a unified system that supports both:

- Static scanning (pre-deploy code analysis)
- Dynamic scanning (runtime request/prompt/response analysis)

This phase establishes architecture baseline and delivery guardrails without changing existing scanner behavior.

## Decision

Adopt a shared-core model with separate execution engines:

1. Shared rule and finding contracts (control-plane owned)
2. Static execution engine (CLI/CI path)
3. Dynamic execution engine (runtime SDK path)
4. Unified finding schema and policy model

## Control Plane vs Data Plane Boundaries

### Control Plane

- Rule registry and versioning
- Policy configuration and enforcement modes
- Tenant/service-level configuration
- Schema and compatibility management

### Data Plane

- Static scan workers (CLI/CI execution)
- Dynamic runtime SDK ingestion and evaluation
- Finding ingestion, deduplication, and reporting sinks

## Current Static Pipeline Components and Interfaces

Current components:

1. CLI entrypoint and command routing
2. Target resolver (local path and GitHub clone support)
3. File traversal/filter/read pipeline
4. Rule loader, plugin registry, and rule engine
5. Reporting formatters (CLI and HTML)

Current interfaces (already present):

- Rule contracts and finding model in `src/rules/types.ts`
- Scan report contract in `src/core/scanner-engine.ts`
- Reporting schema in `src/reporting/schema.ts`

## Dynamic Extension Points

Extension points identified for runtime scanning:

1. Rule contract expansion to support static and dynamic context modes
2. Shared finding schema for static and dynamic sources
3. Policy/action layer for runtime decisions (observe/alert/redact/block/rate-limit)
4. Runtime event ingestion adapter and SDK hooks
5. Correlation pipeline between static and dynamic findings

## Non-Goals (Phase 0)

1. No runtime SDK implementation
2. No production policy enforcement changes
3. No control-plane service deployment
4. No changes to current CLI scan behavior

## Consequences

Positive:

- Clear migration path with reduced refactor risk
- Better separation of concerns between control and execution planes
- Deterministic transition checkpoints for quality and performance verification

Tradeoffs:

- Additional contract/governance overhead before runtime features
- More up-front schema discipline required across teams

## Rollback Strategy

Each future phase must preserve a fallback to static-only mode:

1. Feature flags defaulting runtime functionality to disabled
2. Schema compatibility gates for contract version transitions
3. Explicit canary and dry-run modes before enforcement
