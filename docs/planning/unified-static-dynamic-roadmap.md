# Unified Static + Dynamic Roadmap

## Phase Sequence

### Phase 0: Program Baseline and Guardrails

- Deliver architecture baseline and scope controls
- Freeze non-goals and risk register
- No runtime behavior changes

Rollback point:

- No-op rollback (documentation-only phase)

### Phase 1: Canonical Contracts

- Implement shared contracts: RuleDefinition, StaticContext, DynamicContext, FindingSchema, ActionDecision
- Add contract validation and versioning

Rollback point:

- Keep static engine on prior contract adapter behind compatibility layer

### Phase 2: Static Adapter Migration

- Route static scanning through shared contracts without changing CLI UX
- Preserve deterministic ordering and output shape

Rollback point:

- Runtime flag to select legacy static evaluator

### Phase 3: Dynamic SDK Observe Mode

- Introduce runtime SDK and event ingestion in observe-only mode
- Emit normalized findings with no enforcement actions

Rollback point:

- Disable SDK hooks with feature flag and revert to static-only posture

### Phase 4: Policy and Action Engine

- Add action decisions (observe/alert/redact/block/rate-limit)
- Enable policy simulation and dry-run routes

Rollback point:

- Global policy fallback to observe-only

### Phase 5: Unified Findings Correlation

- Correlate static and dynamic detections
- Introduce deduplication and severity promotion logic

Rollback point:

- Disable correlation layer and retain separate static/dynamic streams

### Phase 6: Scale and Reliability

- Queue-backed workers, retries, backpressure, and ingestion resilience
- Capacity and SLO validation

Rollback point:

- Reduce to single-plane static workers while preserving static delivery

### Phase 7: Privacy and Compliance Hardening

- Enforce minimization, redaction, retention, and access controls
- Add auditability and policy conformance tests

Rollback point:

- Restrict telemetry capture to minimal metadata-only mode

### Phase 8: Release Readiness

- CI/CD release gates, runbooks, and launch controls
- Final go/no-go decision based on objective SLO and quality criteria

Rollback point:

- Hold production enforcement and ship static-only plus observe-mode runtime

## Program-Wide Exit Criteria

1. Deterministic outputs for static and dynamic findings
2. Unified schema compliance for all findings
3. Runtime latency and privacy targets met
4. False-positive drift measured and bounded
5. Rollback path verified at each phase boundary
