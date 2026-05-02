/**
 * Dynamic rule evaluator for runtime scanning.
 * Evaluates dynamic-capable rules against request/response contexts without enforcement.
 */

import { createDynamicContextAdapter, extractEvidenceFromPayload } from "./dynamic-context-adapter";
import type { DynamicRuleDefinition, DynamicRuleEvaluator } from "./dynamic-rules";
import { PolicyEvaluator } from "./policy-evaluator";
import { ActionDecisionEngine, buildAuditEntry } from "./action-decision-engine";
import { AuditLogPipeline } from "./audit-log-pipeline";
import { NoopAuditSink, type AuditSink } from "./audit-sink";
import { RuntimeEventPipeline } from "./runtime-event-pipeline";
import { PrivacyControls } from "./privacy-controls";
import type {
  AuditLogEntry,
  CanaryConfig,
  EnforcementMode,
  RuntimeEvent,
  RuntimeEventPipelineConfig,
  RuntimeEventPipelineMetrics,
  RuntimeContext,
  DynamicFinding,
  SDKStats,
  RuntimePolicyConfig,
  CapturedRequest,
  CapturedResponse,
  ModelMetadata,
} from "./types";
import type { DynamicContext } from "../contracts/types";

/**
 * Evaluates dynamic rules against a request/response context in observe-only mode.
 * Findings are emitted but never block traffic.
 */
export class DynamicEvaluator {
  private rules: DynamicRuleDefinition[] = [];
  private stats: SDKStats = {
    requestsEvaluated: 0,
    requestsSkipped: 0,
    totalFindingsEmitted: 0,
    totalEvaluationTimeMs: 0,
    averageEvaluationTimeMs: 0,
    maxEvaluationTimeMs: 0,
    errorCount: 0,
    retentionDeletes: 0,
    accessDeniedCount: 0,
  };

  private onFinding?: (finding: DynamicFinding) => void | Promise<void>;
  private onError?: (error: Error) => void;
  private evaluationTimeoutMs: number;
  private readonly policyEvaluator: PolicyEvaluator;
  private readonly actionEngine: ActionDecisionEngine;
  private readonly auditPipeline: AuditLogPipeline;
  private readonly privacyControls: PrivacyControls;
  private readonly environment: string;
  private readonly runtimeEventPipelineConfig?: RuntimeEventPipelineConfig;
  private runtimeEventMetrics: RuntimeEventPipelineMetrics = {
    workerCount: 0,
    maxQueueSize: 0,
    peakQueueDepth: 0,
    enqueued: 0,
    processed: 0,
    retries: 0,
    deadLetters: 0,
    backpressureRejects: 0,
  };

  constructor(
    rules: DynamicRuleDefinition[] = [],
    config?: {
      onFinding?: (finding: DynamicFinding) => void | Promise<void>;
      onError?: (error: Error) => void;
      evaluationTimeoutMs?: number;
      environment?: string;
      policy?: RuntimePolicyConfig;
      enforcementMode?: EnforcementMode;
      canary?: CanaryConfig;
      onAuditLog?: (entry: AuditLogEntry) => void | Promise<void>;
      auditSink?: AuditSink;
      runtimeEventPipeline?: RuntimeEventPipelineConfig;
      privacyControls?: PrivacyControls;
    }
  ) {
    this.rules = rules.filter((r) => r.supportsDynamic && r.evaluateDynamic);
    this.onFinding = config?.onFinding;
    this.onError = config?.onError;
    this.evaluationTimeoutMs = config?.evaluationTimeoutMs ?? 50;
    this.environment = config?.environment ?? process.env.NODE_ENV ?? "development";
    this.policyEvaluator = new PolicyEvaluator(config?.policy);
    this.actionEngine = new ActionDecisionEngine(config?.enforcementMode, config?.canary);
    this.privacyControls = config?.privacyControls ?? new PrivacyControls();
    this.auditPipeline = new AuditLogPipeline(
      this.privacyControls,
      config?.onAuditLog,
      config?.auditSink ?? new NoopAuditSink()
    );
    this.runtimeEventPipelineConfig = config?.runtimeEventPipeline;
  }

  /**
   * Evaluates all dynamic rules against a captured request/response context.
   * Returns findings in canonical FindingSchema format.
   * Never blocks execution - failures are logged and processing continues.
   */
  async evaluate(context: RuntimeContext): Promise<DynamicFinding[]> {
    const startTime = performance.now();
    const findings: DynamicFinding[] = [];
    const eventPipeline = new RuntimeEventPipeline(
      async (event: RuntimeEvent) => {
        if (event.type === "finding") {
          if (this.onFinding) {
            await this.onFinding(event.payload as DynamicFinding);
          }
          return;
        }

        await this.auditPipeline.record(event.payload as AuditLogEntry);
      },
      this.runtimeEventPipelineConfig
    );

    try {
      // Create canonical DynamicContext
      const dynamicContext = createDynamicContextAdapter(
        context.request,
        context.response,
        context.model
      );

      // Evaluate each rule
      for (const rule of this.rules) {
        // Check timeout
        const elapsed = performance.now() - startTime;
        if (elapsed > this.evaluationTimeoutMs) {
          break; // Stop evaluating, emit findings collected so far
        }

        try {
          if (!rule.evaluateDynamic) {
            continue;
          }

          const matches = rule.evaluateDynamic(dynamicContext);

          for (let index = 0; index < matches.length; index += 1) {
            const match = matches[index];
            if (!match) {
              continue;
            }

            const finding = this.privacyControls.sanitizeFinding(
              this.createFinding(
                rule,
                match,
                context,
                index
              )
            );

            const policyResolution = this.policyEvaluator.resolve(finding, {
              requestUrl: context.request.url,
              environment: this.environment,
            });
            const actionDecision = this.actionEngine.decide(policyResolution, {
              requestId: context.request.id,
              requestUrl: context.request.url,
            });
            finding.actionDecision = actionDecision;

            const auditEntry = buildAuditEntry(finding, actionDecision, this.environment);

            const findingAccepted = eventPipeline.enqueue({
              id: `${finding.id}:event:finding`,
              type: "finding",
              partitionKey: finding.requestId,
              timestamp: finding.timestamp,
              payload: finding,
            });
            if (!findingAccepted) {
              this.recordError(new Error("Runtime event backpressure dropped finding event"));
            }

            const auditAccepted = eventPipeline.enqueue({
              id: `${finding.id}:event:audit`,
              type: "audit",
              partitionKey: finding.requestId,
              timestamp: finding.timestamp,
              payload: auditEntry,
            });
            if (!auditAccepted) {
              this.recordError(new Error("Runtime event backpressure dropped audit event"));
            }

            findings.push(finding);
            this.stats.totalFindingsEmitted += 1;
          }
        } catch (ruleError) {
          this.recordError(
            ruleError instanceof Error ? ruleError : new Error(String(ruleError))
          );
        }
      }

      this.stats.requestsEvaluated += 1;
    } catch (error) {
      this.recordError(error instanceof Error ? error : new Error(String(error)));
    } finally {
      await eventPipeline.startAndDrain();
      this.runtimeEventMetrics = eventPipeline.getMetrics();
    }

    // Update stats
    const totalTime = performance.now() - startTime;
    this.stats.totalEvaluationTimeMs += totalTime;
    this.stats.maxEvaluationTimeMs = Math.max(
      this.stats.maxEvaluationTimeMs,
      totalTime
    );
    this.stats.averageEvaluationTimeMs =
      this.stats.totalEvaluationTimeMs / this.stats.requestsEvaluated;

    return findings;
  }

  /**
   * Creates a DynamicFinding from a rule match.
   */
  private createFinding(
    rule: DynamicRuleDefinition,
    match: any,
    context: RuntimeContext,
    ordinal: number
  ): DynamicFinding {
    return {
      id: `${context.request.id}:${rule.id}:${ordinal}`,
      ruleId: rule.id,
      engineType: "dynamic",
      requestId: context.request.id,
      requestUrl: context.request.url,
      timestamp: context.request.timestamp,
      tenantId: context.request.tenantId ?? "default",
      ruleName: rule.name,
      category: rule.category,
      severity: rule.severity,
      message: match.message ?? rule.description,
      evidence: extractEvidenceFromPayload(match.evidence, 200),
      confidence: match.confidence ?? 0.5,
      fixSuggestion: rule.fixSuggestion,
      pluginId: "builtin.dynamic",
      modelName: context.model.name,
      version: {
        major: 1,
        minor: 0,
        patch: 0,
      },
    };
  }

  /**
   * Records an error non-fatally.
   * Errors are logged but never block execution (observe-only mode).
   */
  private recordError(error: Error): void {
    this.stats.errorCount += 1;
    this.stats.lastError = error.message;

    if (this.onError) {
      try {
        this.onError(error);
      } catch {
        // Swallow error callback failures
      }
    }
  }

  /**
   * Gets current evaluation statistics.
   */
  getStats(): SDKStats {
    return {
      ...this.stats,
      retentionDeletes: this.auditPipeline.getRetentionDeleteCount(),
    };
  }

  /**
   * Resets statistics counters.
   */
  resetStats(): void {
    this.stats = {
      requestsEvaluated: 0,
      requestsSkipped: 0,
      totalFindingsEmitted: 0,
      totalEvaluationTimeMs: 0,
      averageEvaluationTimeMs: 0,
      maxEvaluationTimeMs: 0,
      errorCount: 0,
      retentionDeletes: 0,
      accessDeniedCount: 0,
    };
  }

  /**
   * Gets the number of active dynamic rules.
   */
  getRuleCount(): number {
    return this.rules.length;
  }

  /**
   * Gets recorded runtime decision audit entries.
   */
  getAuditLogEntries(): readonly AuditLogEntry[] {
    return this.auditPipeline.getEntries();
  }

  getAuditLogEntriesForTenant(tenantId: string): readonly AuditLogEntry[] {
    return this.auditPipeline.getEntriesForTenant(tenantId);
  }

  deleteAuditLogEntriesForTenant(tenantId: string): number {
    return this.auditPipeline.deleteEntriesForTenant(tenantId);
  }

  /**
   * Gets runtime event pipeline metrics.
   */
  getRuntimeEventMetrics(): RuntimeEventPipelineMetrics {
    return { ...this.runtimeEventMetrics };
  }

  incrementAccessDenied(): void {
    this.stats.accessDeniedCount += 1;
  }
}
