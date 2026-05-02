# Phase 8 – Rollback Plan

## Overview

This document describes how to safely roll back `ai-guard` to a previous release and how to verify the rollback was successful.

---

## Rollback Triggers

Initiate rollback immediately when any of the following are true:

| Condition | Threshold |
|-----------|-----------|
| False positive rate | > 0% in production traffic |
| Runtime dead-letter rate | > 1% over 5 minutes |
| Static throughput | < 50 files/sec sustained |
| `npm audit` | High/critical vulnerability introduced |
| CI gate fails on main | Any gate |

---

## Rollback Procedure

### Option A — npm version rollback (fastest)

```sh
# 1. Identify the last known-good version
npm view ai-guard versions

# 2. Install the previous version
npm install @scan5/ai-guard@<PREVIOUS_VERSION>

# 3. Rebuild and verify
npm run build
npm run verify:fast
```

### Option B — Git revert (for source-level rollback)

```sh
# 1. Find the commit that introduced the regression
git log --oneline -20

# 2. Revert the commit (creates a new revert commit — does NOT rewrite history)
git revert <COMMIT_SHA>

# 3. Run full verification before pushing
npm run verify
git push origin main
```

### Option C — Tag-based rollback (for tagged releases)

```sh
# 1. Check out the last known-good tag
git checkout v0.0.9   # replace with actual tag

# 2. Install deps for that tag
npm ci

# 3. Build and verify
npm run verify:fast

# 4. Deploy the checked-out version
```

---

## Post-Rollback Verification

After completing the rollback, run the full verification suite and confirm all gates pass:

```sh
npm run verify:fast
```

Expected terminal output:

```
GATE: TypeScript Build
✔ PASS: TypeScript Build

GATE: Unit Tests
✔ PASS: Unit Tests

GATE: Contract Tests
✔ PASS: Contract Tests

GATE: Integration Tests
✔ PASS: Integration Tests

GATE: Quality Gates (FP rate + latency)
✔ PASS: Quality Gates (FP rate + latency)

  DECISION: ✔ GO — all gates passed
```

---

## Rollback Verification Evidence

Record the following after rollback:

```
Date/time of rollback: ___________
Rolled back from version: ___________
Rolled back to version: ___________
Trigger condition: ___________
npm run verify:fast result: PASS / FAIL
Signed off by: ___________
```

---

## Preventing Re-introduction

Before re-introducing the reverted change:

1. Write a regression test that reproduces the failure condition.
2. Confirm the new test fails on the bad code and passes on the fix.
3. Run the full `npm run verify` suite.
4. Get a second reviewer to sign off on the PR.
