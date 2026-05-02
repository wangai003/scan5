# Phase 8 – Operator Runbook

## Scope

This runbook covers day-2 operations for `ai-guard@0.1.0` in production: monitoring, incident response, capacity actions, and maintenance tasks.

---

## SLO Reference

| Signal | Threshold | Source |
|--------|-----------|--------|
| Static scan throughput | ≥ 50 files/sec | `phase6-load-test-results.json` |
| Static scan p95 latency | ≤ 100 ms | benchmarks |
| Runtime event success rate | ≥ 99% | pipeline metrics |
| False positive rate | 0% | `phase8-quality-gates.test.ts` |
| True positive rate | 100% | `phase8-quality-gates.test.ts` |
| SDK cold-start p95 | ≤ 5 ms | quality gate |

---

## Monitoring Checklist (on-call rotation)

```
[ ] npm run verify:fast          — all gates green?
[ ] Dead-letter queue depth      — sdk.getDiagnostics().runtimePipeline.deadLetters == 0?
[ ] Audit log retention deletes  — sdk.getDiagnostics().stats.retentionDeletes trending up?
[ ] Access-denied count          — sdk.getDiagnostics().stats.accessDeniedCount > 0?
[ ] Worker dead-letter files     — workerMetrics.deadLetters > 0?
```

---

## Incident Playbooks

### INC-01: High false-positive rate

**Symptom:** Users report legitimate code being blocked.  
**Detection:** Quality gate `phase8-quality-gates` fails; `fpRate > 0`.

**Triage:**
1. Run `npm run test:quality` locally and capture the JSON metric lines.
2. Identify which `ruleId` fired on a suppress fixture.
3. Review the rule regex in `src/rules/plugins/`.

**Resolution:**
- Tighten the regex negative-lookahead for the offending rule.
- Add the new fixture to the suppress fixture table in `phase8-quality-gates.test.ts`.
- Raise threshold evidence in PR description.

**Rollback trigger:** FP rate > 0% on any release candidate → block release (NO-GO).

---

### INC-02: Runtime event dead-letter queue growing

**Symptom:** `sdk.getDiagnostics().runtimePipeline.deadLetters` > 0 and increasing.

**Triage:**
1. Inspect handler errors via `sdk.scrubForLog(error.message)` (never log raw error).
2. Check downstream service availability (LLM gateway, audit sink).
3. Check queue depth: `pendingEvents` near `maxQueueSize` = backpressure.

**Resolution options:**
- Increase `workerCount` for throughput.
- Increase `maxRetries` if failures are transient.
- Drain dead-letter: restart the SDK instance (events are in-process only, not persistent).

**Rollback trigger:** dead-letter rate > 1% over a 5-minute window.

---

### INC-03: Static scan throughput drop

**Symptom:** Throughput falls below 50 files/sec SLO.

**Triage:**
1. Run `npm run benchmark:phase6` on the affected node.
2. Check `workerMetrics.deadLetters` > 0 (workers failing silently).
3. Profile I/O: large files, slow disk, NFS mount.

**Resolution:**
- Scale `workerCount` (default 8; safe up to `os.cpus().length * 2`).
- Increase `cacheEntries` to improve cache hit rate.
- Shard across multiple processes by file-path partition (see `phase6-capacity-planning.md`).

---

### INC-04: Tenant access denied unexpectedly

**Symptom:** `sdk.getAuditLogsForTenant()` returns empty or throws; `accessDeniedCount` rising.

**Triage:**
1. Verify `x-tenant-id` header is set correctly by the calling service.
2. Check `tenantRoles` map includes the requesting tenant.
3. Review `sdk.getAccessAuditTrail()` for recent denials.

**Resolution:**
- Add the tenant to `tenantRoles` with the appropriate role.
- If `isolateTenants: true`, cross-tenant reads require `admin` role.

---

### INC-05: Build or test gate fails in CI

**Triage:**
1. Inspect CI artifacts: `unit-results.txt`, `contract-results.txt`, `quality-results.txt`.
2. Run locally: `npm run verify:fast`.

**Resolution:**
- Fix the failing test.
- Do **not** bypass the CI gate with `--no-verify` or by skipping tests.
- Rollback the triggering commit if fix is not immediate (see rollback plan).

---

## Routine Maintenance

### Rotate rule-pack version

After updating any rule, the rule-pack version hash auto-updates (SHA-256 of all plugin/rule IDs). Cached scan results for old rule-packs are automatically invalidated — no manual flush needed.

### Audit log retention enforcement

Retention is enforced on every `record()` call. To force a manual retention pass:
```ts
sdk.deleteAuditLogsForTenant("admin-tenant");
```

### Dependency updates

```sh
npm audit               # check for vulnerabilities
npm outdated            # check for outdated deps
npm update              # apply compatible updates
npm run verify:fast     # re-validate all gates
```
