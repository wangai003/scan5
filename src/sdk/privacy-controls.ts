import type {
  AccessAuditEntry,
  AuditLogEntry,
  DynamicFinding,
  PrivacyControlsConfig,
  TenantRole,
} from "./types";

const DEFAULT_REDACTION = "[REDACTED]";

const DEFAULT_PII_PATTERNS: readonly RegExp[] = [
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
  /\b(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}\b/g,
  /\b\d{3}-\d{2}-\d{4}\b/g,
  /\b(?:\d[ -]*?){13,16}\b/g,
];

const DEFAULT_SECRET_PATTERNS: readonly RegExp[] = [
  /\bsk-[a-zA-Z0-9]{16,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\b(?:api[_-]?key|token|password|secret)\s*[:=]\s*[^\s,;]+/gi,
  /-----BEGIN [A-Z ]+ PRIVATE KEY-----[\s\S]*?-----END [A-Z ]+ PRIVATE KEY-----/g,
];

type ResolvedPrivacyControlsConfig = {
  redactionToken: string;
  piiScrubbingEnabled: boolean;
  secretScrubbingEnabled: boolean;
  retention: {
    maxEntries: number;
    maxAgeMs: number;
  };
  accessControl: {
    enforceTenantIsolation: boolean;
    allowCrossTenantReadForAdmins: boolean;
    tenantRoles: Record<string, TenantRole>;
  };
  maxLoggedStringLength: number;
};

export class PrivacyControls {
  private readonly config: ResolvedPrivacyControlsConfig;

  constructor(config?: PrivacyControlsConfig) {
    this.config = {
      redactionToken: config?.redactionToken ?? DEFAULT_REDACTION,
      piiScrubbingEnabled: config?.piiScrubbingEnabled ?? true,
      secretScrubbingEnabled: config?.secretScrubbingEnabled ?? true,
      retention: {
        maxEntries: Math.max(1, config?.retention?.maxEntries ?? 10_000),
        maxAgeMs: Math.max(1, config?.retention?.maxAgeMs ?? 7 * 24 * 60 * 60 * 1000),
      },
      accessControl: {
        enforceTenantIsolation: config?.accessControl?.enforceTenantIsolation ?? true,
        allowCrossTenantReadForAdmins:
          config?.accessControl?.allowCrossTenantReadForAdmins ?? true,
        tenantRoles: { ...(config?.accessControl?.tenantRoles ?? {}) },
      },
      maxLoggedStringLength: Math.max(64, config?.maxLoggedStringLength ?? 512),
    };
  }

  getRetentionPolicy(): { maxEntries: number; maxAgeMs: number } {
    return { ...this.config.retention };
  }

  sanitizeFinding(finding: DynamicFinding): DynamicFinding {
    return {
      ...finding,
      message: this.scrubText(finding.message),
      evidence: finding.evidence ? this.scrubText(finding.evidence) : undefined,
      fixSuggestion: this.scrubText(finding.fixSuggestion),
    };
  }

  sanitizeAuditEntry(entry: AuditLogEntry): AuditLogEntry {
    return {
      ...entry,
      reason: this.scrubText(entry.reason),
      requestUrl: this.scrubText(entry.requestUrl),
    };
  }

  scrubForLog(input: string): string {
    const scrubbed = this.scrubText(input);
    if (scrubbed.length <= this.config.maxLoggedStringLength) {
      return scrubbed;
    }
    return `${scrubbed.slice(0, this.config.maxLoggedStringLength)}...`;
  }

  scrubValue<T>(value: T): T {
    return scrubUnknownValue(value, (text) => this.scrubText(text)) as T;
  }

  enforceRetention(entries: readonly AuditLogEntry[], now: number = Date.now()): AuditLogEntry[] {
    const minTimestamp = now - this.config.retention.maxAgeMs;
    const ageFiltered = entries.filter((entry) => entry.timestamp >= minTimestamp);
    if (ageFiltered.length <= this.config.retention.maxEntries) {
      return ageFiltered;
    }

    const sorted = [...ageFiltered].sort((left, right) => right.timestamp - left.timestamp);
    return sorted.slice(0, this.config.retention.maxEntries);
  }

  canAccessTenant(requestingTenantId: string, targetTenantId: string): {
    allowed: boolean;
    reason: string;
    requesterRole: TenantRole;
  } {
    const requesterRole = this.resolveTenantRole(requestingTenantId);

    if (!this.config.accessControl.enforceTenantIsolation) {
      return {
        allowed: true,
        reason: "Tenant isolation disabled",
        requesterRole,
      };
    }

    if (requestingTenantId === targetTenantId) {
      return {
        allowed: true,
        reason: "Same-tenant access",
        requesterRole,
      };
    }

    if (
      requesterRole === "admin" &&
      this.config.accessControl.allowCrossTenantReadForAdmins
    ) {
      return {
        allowed: true,
        reason: "Admin cross-tenant access",
        requesterRole,
      };
    }

    return {
      allowed: false,
      reason: "Tenant isolation policy denied cross-tenant access",
      requesterRole,
    };
  }

  createAccessAuditEntry(params: {
    requestingTenantId: string;
    targetTenantId: string;
    action: "read-audit-logs" | "delete-audit-logs";
    allowed: boolean;
    reason: string;
  }): AccessAuditEntry {
    return {
      id: `access:${params.requestingTenantId}:${params.targetTenantId}:${Date.now()}`,
      timestamp: Date.now(),
      requestingTenantId: params.requestingTenantId,
      targetTenantId: params.targetTenantId,
      action: params.action,
      allowed: params.allowed,
      reason: params.reason,
    };
  }

  private scrubText(input: string): string {
    let output = input;

    if (this.config.secretScrubbingEnabled) {
      for (const pattern of DEFAULT_SECRET_PATTERNS) {
        output = output.replace(pattern, this.config.redactionToken);
      }
    }

    if (this.config.piiScrubbingEnabled) {
      for (const pattern of DEFAULT_PII_PATTERNS) {
        output = output.replace(pattern, this.config.redactionToken);
      }
    }

    return output;
  }

  private resolveTenantRole(tenantId: string): TenantRole {
    return this.config.accessControl.tenantRoles[tenantId] ?? "reader";
  }
}

function scrubUnknownValue(
  value: unknown,
  scrub: (text: string) => string,
  depth = 0
): unknown {
  if (depth > 6) {
    return "[TRUNCATED]";
  }

  if (typeof value === "string") {
    return scrub(value);
  }

  if (Array.isArray(value)) {
    return value.map((entry) => scrubUnknownValue(entry, scrub, depth + 1));
  }

  if (value && typeof value === "object") {
    const input = value as Record<string, unknown>;
    const output: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input)) {
      output[key] = scrubUnknownValue(val, scrub, depth + 1);
    }
    return output;
  }

  return value;
}
