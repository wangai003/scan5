# Phase 8 – Production Readiness Checklist

Complete this checklist before every release. Each item must be checked and evidenced. A single unchecked item is a NO-GO.

---

## 1. Build & Tests

```
[ ] `npm run build` exits 0 — no TypeScript errors
[ ] `npm test` — 0 failures, all tests listed
[ ] `npm run test:contracts` — contract suite passes
[ ] `npm run test:integration` — integration suite passes
[ ] `npm run test:quality` — FP rate 0%, TP rate 100%, latency thresholds met
[ ] `npm run benchmark:phase6` — SLO results written to phase6-load-test-results.json
```

Evidence required: paste final line of `npm test` output showing `pass N fail 0`.

---

## 2. Security & Compliance

```
[ ] `npm audit` — 0 high/critical vulnerabilities
[ ] `capturePayloads: false` is the default in AiGuardSdk constructor
[ ] PII and secret scrubbing tests pass (phase7-privacy-compliance test suite)
[ ] No raw secrets appear in any log output (verified with scrubForLog)
[ ] Tenant isolation is enforced: cross-tenant read returns 403/empty without admin role
[ ] Audit trail is non-repudiable: accessAuditTrail entries are immutable records
```

---

## 3. Operational Readiness

```
[ ] Dead-letter queue depth = 0 during load test
[ ] Peak queue depth ≤ maxQueueSize during load test (bounded memory proven)
[ ] Worker retry rate ≤ 20% (phase6 SLO)
[ ] Cache hit rate reported in benchmark results
[ ] Operator runbook reviewed and up to date
[ ] Rollback plan tested (see phase8-rollback-plan.md)
```

---

## 4. Configuration Hygiene

```
[ ] All configurable thresholds are documented in phase7-compliance-configuration.md
[ ] Default configuration is safe-by-default (no PII capture, no cross-tenant leak)
[ ] Retention policy is configured (maxAgeMs + maxEntries)
[ ] Release version bumped in package.json
```

---

## 5. Documentation

```
[ ] README reflects current feature set
[ ] ARCHITECTURE.md matches implemented modules
[ ] Migration guide updated for any breaking changes
[ ] Phase-specific docs present in docs/operations/
[ ] READINESS_REVIEW.md signed off
```

---

## 6. Release Decision

| Check | Result | Evidence |
|-------|--------|----------|
| All unit tests pass | | `npm test` output |
| FP rate = 0% | | quality gate JSON metric |
| TP rate = 100% | | quality gate JSON metric |
| Static throughput ≥ 50 files/s | | phase6-load-test-results.json |
| p95 latency ≤ 100 ms | | phase6-load-test-results.json |
| Runtime success rate ≥ 99% | | phase6-load-test-results.json |
| `npm audit` clean | | output |
| Rollback tested | | see rollback plan |

**Release decision:** ☐ GO  ☐ NO-GO

**Signed off by:** ___________________  **Date:** ___________
