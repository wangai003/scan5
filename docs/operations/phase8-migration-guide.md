# Phase 8 – Migration Guide

## Overview

This guide covers migrating from `ai-guard` pre-release to `0.1.0` (GA). It addresses breaking changes, configuration migration, and data migration for the audit log and retention systems introduced in Phase 7.

---

## Breaking Changes

### 1. `capturePayloads` defaults to `false`

**Before (pre-Phase 7):**
```ts
const sdk = new AiGuardSdk(); // capturePayloads was true
```

**After (0.1.0):**
```ts
const sdk = new AiGuardSdk(); // capturePayloads is now false – request bodies are NOT stored
```

**Action required:** If you relied on payload capture for debugging, opt in explicitly:
```ts
const sdk = new AiGuardSdk({ capturePayloads: true }); // only in non-production environments
```

---

### 2. Tenant ID is required on multi-tenant deployments

The middleware now extracts `tenantId` from the `x-tenant-id` request header (or `body.tenantId`). Without it, requests are attributed to `"default"`.

**Action required for multi-tenant deployments:**
- Ensure each downstream service sets `x-tenant-id` on every request.
- Create a tenant roles map and pass it to `PrivacyControlsConfig.tenantAccessControl`.

```ts
const sdk = new AiGuardSdk({
  privacy: {
    tenantAccessControl: {
      tenantRoles: {
        "tenant-a": ["viewer"],
        "tenant-b": ["admin"],
      },
      isolateTenants: true,
    },
  },
});
```

---

### 3. Audit log API now enforces tenant isolation

`sdk.getAuditLogs()` is deprecated in favour of `sdk.getAuditLogsForTenant(requestingTenantId)`. The old method still returns all entries but will be removed in `0.2.0`.

---

### 4. Runtime event pipeline is now opt-in with config

If you previously accessed `DynamicEvaluator` directly and configured a handler, wrap it in `RuntimeEventPipelineConfig`:

```ts
const sdk = new AiGuardSdk({
  runtimePipeline: {
    workerCount: 4,
    maxQueueSize: 512,
    maxRetries: 3,
    retryBaseDelayMs: 50,
  },
});
```

---

## Step-by-Step Migration

### Step 1 – Update dependency

```sh
npm install @scan5/ai-guard@0.1.0
```

### Step 2 – Update SDK instantiation

Audit your codebase for `new AiGuardSdk(`:

```sh
grep -r "new AiGuardSdk" src/
```

Apply the config changes listed above.

### Step 3 – Update middleware registration

Ensure the middleware is registered before any route handlers:

```ts
import { createAiGuardMiddleware } from "ai-guard/sdk";

app.use(createAiGuardMiddleware(sdk));
```

The tenant propagation is automatic; no further changes required.

### Step 4 – Configure retention policies (new in Phase 7)

Add a retention policy to bound audit log memory:

```ts
const sdk = new AiGuardSdk({
  privacy: {
    retention: {
      maxAgeMs: 7 * 24 * 60 * 60 * 1000,  // 7 days
      maxEntries: 10_000,
    },
  },
});
```

### Step 5 – Validate with quality gate

```sh
npm run verify:fast
```

All gates must pass before deploying.

---

## Rollback

See [phase8-rollback-plan.md](phase8-rollback-plan.md) for the full rollback procedure.
