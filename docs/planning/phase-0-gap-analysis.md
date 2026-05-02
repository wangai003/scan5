# Phase 0 Gap Analysis: Static-Only to Unified Static + Dynamic

## Gap Analysis Table

| Area | Current State | Target State | Gap | Priority |
| --- | --- | --- | --- | --- |
| Rule Contracts | Static-focused context assumptions | Shared static/dynamic context contracts | Need mode-aware interfaces and compatibility metadata | High |
| Execution Engines | Static CLI engine only | Static + runtime dynamic engines | Dynamic runtime pipeline missing | High |
| Policy Actions | Report-only outcome | Runtime action decisions | Policy/action engine missing | High |
| Findings Schema | Static finding model | Unified cross-plane model | Need source-mode normalization and correlation keys | High |
| Operations | Local/CI execution only | Scalable queue + ingestion architecture | Data-plane scaling primitives missing | Medium |
| Privacy Controls | Static code scan context | Runtime telemetry controls | Redaction/retention controls missing for dynamic path | High |
| Monitoring | Scanner logs + benchmark command | End-to-end static/dynamic KPIs | Runtime SLO and drift monitoring missing | Medium |

## Risk Register (Phase 0 Baseline)

| Risk | Description | Impact | Mitigation |
| --- | --- | --- | --- |
| Latency Risk | Dynamic evaluation can increase request latency | High | Observe-first mode, route canaries, strict latency budgets |
| Privacy Risk | Runtime prompt/response data may contain sensitive content | High | Redaction-by-default, minimization policy, retention controls |
| False-Positive Drift | Dynamic and static detections may diverge by context | High | Shared rule contracts, confidence calibration, correlation feedback loop |
| Compatibility Risk | Contract changes can break existing static pipeline | Medium | Versioned schemas, compatibility tests, phased rollouts |
| Operational Complexity | Added control/data-plane components increase failure modes | Medium | Incremental rollout, runbooks, load and chaos testing |

## Acceptance Mapping

Phase 0 acceptance criteria are satisfied by:

1. No code behavior changes in scanner execution path
2. Roadmap with rollback points (documented in Phase 0 roadmap)
3. Explicit risk coverage for latency, privacy, and false-positive drift
