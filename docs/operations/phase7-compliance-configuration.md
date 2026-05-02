# Phase 7 Compliance Configuration

## Objective

This guide documents privacy, security, and compliance controls for runtime telemetry and storage.

## Default Privacy Posture

By default, SDK telemetry is hardened for production:

- `capturePayloads: false`
- PII scrubbing enabled
- Secret scrubbing enabled
- Tenant isolation enabled
- Audit log retention enabled

This ensures raw sensitive payload logging is disabled by default.

## SDK Privacy Configuration

Example:

```ts
import { AIGuardSDK } from "@ai-guard/sdk";

const sdk = new AIGuardSDK({
  capturePayloads: false,
  privacyControls: {
    redactionToken: "[REDACTED]",
    piiScrubbingEnabled: true,
    secretScrubbingEnabled: true,
    retention: {
      maxEntries: 20000,
      maxAgeMs: 30 * 24 * 60 * 60 * 1000,
    },
    accessControl: {
      enforceTenantIsolation: true,
      allowCrossTenantReadForAdmins: true,
      tenantRoles: {
        "tenant-admin": "admin",
        "tenant-a": "reader",
      },
    },
    maxLoggedStringLength: 512,
  },
});
```

## Retention and Deletion

Retention policy is enforced on each audit record write and read:

- `maxAgeMs`: drop records older than threshold
- `maxEntries`: keep only newest N records

Deletion API:

- `deleteAuditLogsForTenant(requestingTenantId, targetTenantId?)`

Access is validated via tenant access controls and all access/delete actions are recorded in access audit trail.

## Tenant Access Controls

APIs:

- `getAuditLogsForTenant(requestingTenantId, targetTenantId?)`
- `deleteAuditLogsForTenant(requestingTenantId, targetTenantId?)`
- `getAccessAuditTrail()`

Policies:

- same-tenant reads/deletes allowed
- cross-tenant access denied unless requester role is admin and override is enabled

## Secret-Safe Logging

Use:

- `sdk.scrubForLog(message)`

This strips common secret and PII patterns before writing logs.

## Verification Checklist

- No raw payload logs by default (`capturePayloads` false).
- Retention limits enforced (`maxAgeMs`, `maxEntries`).
- Unauthorized tenant access attempts denied and auditable.
- PII/secret scrubbing tests passing.
