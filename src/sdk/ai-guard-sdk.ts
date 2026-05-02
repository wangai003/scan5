/**
 * AI Guard SDK - Main runtime API
 * 
 * Entry point for integrating dynamic security scanning into LLM applications.
 * Provides middleware hooks for capturing requests/responses and emitting findings.
 */

import { DynamicEvaluator } from "./dynamic-evaluator";
import { getBuiltinDynamicRules } from "./dynamic-rules";
import { PrivacyControls } from "./privacy-controls";
import { NoopAuditSink, type AuditSink } from "./audit-sink";
import type {
  AccessAuditEntry,
  AuditLogEntry,
  SDKConfig,
  CapturedRequest,
  CapturedResponse,
  ModelMetadata,
  RuntimeContext,
  DynamicFinding,
  SDKStats,
} from "./types";

/**
 * AI Guard SDK instance.
 * Manages runtime security scanning in observe-only mode.
 */
export class AIGuardSDK {
  private config: Required<SDKConfig>;
  private evaluator: DynamicEvaluator;
  private enabled: boolean = true;
  private readonly privacyControls: PrivacyControls;
  private readonly accessAuditTrail: AccessAuditEntry[] = [];
  private readonly auditSink: AuditSink;

  constructor(config?: SDKConfig) {
    this.config = {
      enabled: config?.enabled ?? true,
      evaluationTimeoutMs: config?.evaluationTimeoutMs ?? 50,
      maxPayloadBytes: config?.maxPayloadBytes ?? 100_000,
      onFinding: config?.onFinding ?? (() => {}),
      onError: config?.onError ?? (() => {}),
      sampleRatePercent: config?.sampleRatePercent ?? 100,
      capturePayloads: config?.capturePayloads ?? false,
      environment: config?.environment ?? process.env.NODE_ENV ?? "development",
      policy: config?.policy ?? { defaultAction: "observe", rules: [] },
      enforcementMode: config?.enforcementMode ?? "dry-run",
      canary: config?.canary ?? { percentage: 0, routes: [], seed: "ai-guard" },
      onAuditLog: config?.onAuditLog ?? (() => {}),
      runtimeEventPipeline: config?.runtimeEventPipeline ?? {
        workerCount: 4,
        maxQueueSize: 1000,
        maxRetries: 2,
        retryBaseDelayMs: 5,
      },
      privacyControls: config?.privacyControls ?? {
        piiScrubbingEnabled: true,
        secretScrubbingEnabled: true,
        redactionToken: "[REDACTED]",
        retention: {
          maxEntries: 10_000,
          maxAgeMs: 7 * 24 * 60 * 60 * 1000,
        },
        accessControl: {
          enforceTenantIsolation: true,
          allowCrossTenantReadForAdmins: true,
          tenantRoles: {},
        },
        maxLoggedStringLength: 512,
      },
      auditSink: config?.auditSink ?? new NoopAuditSink(),
    };

    // Production startup assertion: tenant isolation MUST be enabled.
    // Fail fast so a misconfigured deployment never silently exposes cross-tenant data.
    const env = this.config.environment;
    const isolation = this.config.privacyControls?.accessControl?.enforceTenantIsolation;
    if (env === "production" && isolation !== true) {
      throw new Error(
        "[ai-guard] Production startup failed: " +
          "privacyControls.accessControl.enforceTenantIsolation must be true in production. " +
          "Set it explicitly to silence this check."
      );
    }

    this.privacyControls = new PrivacyControls(this.config.privacyControls);
    this.enabled = this.config.enabled;
    this.auditSink = this.config.auditSink;
    const dynamicRules = getBuiltinDynamicRules();
    this.evaluator = new DynamicEvaluator(dynamicRules, {
      onFinding: this.config.onFinding,
      onError: this.config.onError,
      evaluationTimeoutMs: this.config.evaluationTimeoutMs,
      environment: this.config.environment,
      policy: this.config.policy,
      enforcementMode: this.config.enforcementMode,
      canary: this.config.canary,
      onAuditLog: this.config.onAuditLog,
      runtimeEventPipeline: this.config.runtimeEventPipeline,
      privacyControls: this.privacyControls,
      auditSink: this.auditSink,
    });
  }

  /**
   * Performs observe-only scanning of a request/response cycle.
   * Never blocks execution; findings are emitted to configured callback.
   *
   * @returns DynamicFinding[] - Findings emitted during this evaluation
   */
  async scanRequestResponse(
    request: CapturedRequest,
    response: CapturedResponse,
    model: ModelMetadata
  ): Promise<DynamicFinding[]> {
    // Safety: If disabled, return immediately with zero overhead
    if (!this.enabled) {
      return [];
    }

    // Apply sampling
    if (!this.shouldSample()) {
      return [];
    }

    const safeRequest = this.config.capturePayloads
      ? {
          ...request,
          body: this.privacyControls.scrubValue(request.body),
        }
      : {
          ...request,
          body: undefined,
        };

    const safeResponse = this.config.capturePayloads
      ? {
          ...response,
          body: this.privacyControls.scrubValue(response.body),
        }
      : {
          ...response,
          body: undefined,
        };

    // Create runtime context
    const context: RuntimeContext = {
      request: safeRequest,
      response: safeResponse,
      model,
      executionStartMs: performance.now(),
      evaluationDeadlineMs: performance.now() + this.config.evaluationTimeoutMs,
    };

    // Evaluate (non-blocking, observe-only)
    const findings = await this.evaluator.evaluate(context);

    return findings;
  }

  /**
   * Determines if this request should be sampled based on configuration.
   */
  private shouldSample(): boolean {
    if (this.config.sampleRatePercent >= 100) {
      return true;
    }
    if (this.config.sampleRatePercent <= 0) {
      return false;
    }
    return Math.random() * 100 <= this.config.sampleRatePercent;
  }

  /**
   * Enable or disable the SDK at runtime.
   */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  /**
   * Gets current SDK status.
   */
  isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Gets runtime statistics.
   */
  getStats(): SDKStats {
    return this.evaluator.getStats();
  }

  /**
   * Resets runtime statistics.
   */
  resetStats(): void {
    this.evaluator.resetStats();
  }

  /**
   * Gets diagnostic information.
   */
  getDiagnostics(): {
    enabled: boolean;
    rulesLoaded: number;
    stats: SDKStats;
    config: {
      environment: string;
      evaluationTimeoutMs: number;
      sampleRatePercent: number;
      capturePayloads: boolean;
      enforcementMode: string;
      canaryPercentage: number;
    };
    runtimeEventPipeline: {
      workerCount: number;
      maxQueueSize: number;
      peakQueueDepth: number;
      enqueued: number;
      processed: number;
      retries: number;
      deadLetters: number;
      backpressureRejects: number;
    };
    privacyControls: {
      retentionMaxEntries?: number;
      retentionMaxAgeMs?: number;
      tenantIsolationEnabled?: boolean;
    };
  } {
    return {
      enabled: this.enabled,
      rulesLoaded: this.evaluator.getRuleCount(),
      stats: this.getStats(),
      config: {
        environment: this.config.environment,
        evaluationTimeoutMs: this.config.evaluationTimeoutMs,
        sampleRatePercent: this.config.sampleRatePercent,
        capturePayloads: this.config.capturePayloads,
        enforcementMode: this.config.enforcementMode,
        canaryPercentage: this.config.canary.percentage ?? 0,
      },
      runtimeEventPipeline: this.evaluator.getRuntimeEventMetrics(),
      privacyControls: {
        retentionMaxEntries: this.config.privacyControls.retention?.maxEntries,
        retentionMaxAgeMs: this.config.privacyControls.retention?.maxAgeMs,
        tenantIsolationEnabled:
          this.config.privacyControls.accessControl?.enforceTenantIsolation,
      },
    };
  }

  /**
   * Gets decision audit entries collected during this SDK lifecycle.
   */
  getAuditLogs(): readonly AuditLogEntry[] {
    return this.evaluator.getAuditLogEntries();
  }

  getAuditLogsForTenant(
    requestingTenantId: string,
    targetTenantId: string = requestingTenantId
  ): readonly AuditLogEntry[] {
    const access = this.privacyControls.canAccessTenant(requestingTenantId, targetTenantId);
    this.recordAccessAudit(
      this.privacyControls.createAccessAuditEntry({
        requestingTenantId,
        targetTenantId,
        action: "read-audit-logs",
        allowed: access.allowed,
        reason: access.reason,
      })
    );

    if (!access.allowed) {
      this.evaluator.incrementAccessDenied();
      throw new Error("Access denied by tenant isolation policy");
    }

    return this.evaluator.getAuditLogEntriesForTenant(targetTenantId);
  }

  deleteAuditLogsForTenant(
    requestingTenantId: string,
    targetTenantId: string = requestingTenantId
  ): number {
    const access = this.privacyControls.canAccessTenant(requestingTenantId, targetTenantId);
    this.recordAccessAudit(
      this.privacyControls.createAccessAuditEntry({
        requestingTenantId,
        targetTenantId,
        action: "delete-audit-logs",
        allowed: access.allowed,
        reason: access.reason,
      })
    );

    if (!access.allowed) {
      throw new Error("Access denied by tenant isolation policy");
    }

    return this.evaluator.deleteAuditLogEntriesForTenant(targetTenantId);
  }

  getAccessAuditTrail(): readonly AccessAuditEntry[] {
    return [...this.accessAuditTrail];
  }

  scrubForLog(input: string): string {
    return this.privacyControls.scrubForLog(input);
  }

  private recordAccessAudit(entry: AccessAuditEntry): void {
    const maxEntries =
      this.config.privacyControls.retention?.maxEntries ?? 10_000;
    this.accessAuditTrail.push(entry);
    if (this.accessAuditTrail.length > maxEntries) {
      this.accessAuditTrail.splice(
        0,
        this.accessAuditTrail.length - maxEntries
      );
    }
  }
}

/**
 * Global SDK instance (singleton).
 * Initialized on first use.
 */
let globalSDK: AIGuardSDK | null = null;

/**
 * Gets the global SDK instance, initializing if necessary.
 */
export function getSDK(config?: SDKConfig): AIGuardSDK {
  if (!globalSDK) {
    globalSDK = new AIGuardSDK(config);
  }
  return globalSDK;
}

/**
 * Resets the global SDK instance (useful for testing).
 */
export function resetSDK(): void {
  globalSDK = null;
}
