/**
 * AI Guard Runtime SDK - Dynamic scanning in observe-only mode
 * 
 * This SDK provides runtime monitoring of LLM applications without blocking traffic.
 * It captures request/response data, evaluates dynamic rules, and emits findings in
 * canonical schema format.
 */

/**
 * SDK configuration options.
 */
import type { AuditSink } from "./audit-sink";
export type { AuditSink };

export type TenantRole = "admin" | "reader";

export type RetentionPolicyConfig = {
  maxEntries?: number;
  maxAgeMs?: number;
};

export type TenantAccessControlConfig = {
  enforceTenantIsolation?: boolean;
  allowCrossTenantReadForAdmins?: boolean;
  tenantRoles?: Record<string, TenantRole>;
};

export type PrivacyControlsConfig = {
  redactionToken?: string;
  piiScrubbingEnabled?: boolean;
  secretScrubbingEnabled?: boolean;
  retention?: RetentionPolicyConfig;
  accessControl?: TenantAccessControlConfig;
  maxLoggedStringLength?: number;
};

export type AccessAuditEntry = {
  id: string;
  timestamp: number;
  requestingTenantId: string;
  targetTenantId: string;
  action: "read-audit-logs" | "delete-audit-logs";
  allowed: boolean;
  reason: string;
};

export type SDKConfig = {
  /**
   * Globally enable or disable the SDK.
   * Default: true
   */
  enabled?: boolean;

  /**
   * Maximum time to spend evaluating rules per request (ms).
   * Evaluation stops if exceeded, findings up to that point are emitted.
   * Default: 50ms (targets <1% latency overhead)
   */
  evaluationTimeoutMs?: number;

  /**
   * Maximum size of request/response payloads to capture (bytes).
   * Payloads larger than this are sampled or truncated.
   * Default: 100KB
   */
  maxPayloadBytes?: number;

  /**
   * Callback for emitting findings during observation.
   * Findings are emitted to this callback in real-time.
   */
  onFinding?: (finding: DynamicFinding) => void | Promise<void>;

  /**
   * Callback for SDK errors.
   * Errors are non-fatal; SDK fails open (does not block traffic).
   */
  onError?: (error: Error) => void;

  /**
   * Sample rate: percentage of requests to evaluate (0-100).
   * Default: 100 (evaluate all requests)
   */
  sampleRatePercent?: number;

  /**
   * Whether to capture full request/response bodies.
   * If false, only metadata and headers are captured.
   * Default: true
   */
  capturePayloads?: boolean;

  /**
   * Runtime environment name used by policy rules (example: development, staging, production).
   * Default: process.env.NODE_ENV ?? "development"
   */
  environment?: string;

  /**
   * Policy configuration for mapping findings to runtime actions.
   */
  policy?: RuntimePolicyConfig;

  /**
   * Enforcement rollout mode.
   * - dry-run: always observe, never enforce
   * - canary: enforce only for canary traffic
   * - enforce: enforce actions immediately
   * Default: dry-run
   */
  enforcementMode?: EnforcementMode;

  /**
   * Canary rollout configuration.
   */
  canary?: CanaryConfig;

  /**
   * Callback for per-finding policy/audit decisions.
   */
  onAuditLog?: (entry: AuditLogEntry) => void | Promise<void>;

  /**
   * Runtime event pipeline settings for resilient async emission.
   */
  runtimeEventPipeline?: RuntimeEventPipelineConfig;

  /**
   * Privacy, data-minimization, retention, and tenant access controls.
   */
  privacyControls?: PrivacyControlsConfig;
  /**
   * Persistent audit sink for durable out-of-process storage of audit log
   * entries.  When provided, every sanitized AuditLogEntry is forwarded to
   * `auditSink.write()` in addition to the in-process store.
   *
   * Default: NoopAuditSink (entries are only held in process memory)
   *
   * Built-in options:
   *   - FileAuditSink      — appends NDJSON to a local file
   *   - CompositeAuditSink — fans out to multiple sinks
   */
  auditSink?: AuditSink;
};

/**
 * Runtime action that can be requested by policy.
 */
export type RuntimeAction = "observe" | "alert" | "redact" | "block" | "rate-limit";

/**
 * Rollout mode for policy enforcement.
 */
export type EnforcementMode = "dry-run" | "canary" | "enforce";

/**
 * Config for canary enforcement.
 */
export type CanaryConfig = {
  /**
   * Percentage of requests eligible for enforcement (0-100).
   * Default: 0
   */
  percentage?: number;

  /**
   * Route patterns always included in canary (supports wildcard *).
   */
  routes?: readonly string[];

  /**
   * Seed used for deterministic percentage bucketing.
   * Default: "ai-guard"
   */
  seed?: string;
};

/**
 * A single policy rule used to select runtime actions.
 */
export type RuntimePolicyRule = {
  id: string;
  action: RuntimeAction;
  priority?: number;
  minimumSeverity?: DynamicFinding["severity"];
  minimumConfidence?: number;
  routes?: readonly string[];
  environments?: readonly string[];
};

/**
 * Runtime policy config.
 */
export type RuntimePolicyConfig = {
  defaultAction?: RuntimeAction;
  rules?: readonly RuntimePolicyRule[];
};

/**
 * Policy match output for a finding.
 */
export type PolicyResolution = {
  action: RuntimeAction;
  reason: string;
  policyRuleId?: string;
};

/**
 * Final action decision after applying rollout mode.
 */
export type ActionDecision = {
  intendedAction: RuntimeAction;
  appliedAction: RuntimeAction;
  enforced: boolean;
  enforcementMode: EnforcementMode;
  canaryMatched: boolean;
  reason: string;
  policyRuleId?: string;
};

/**
 * Audit log event for each policy/action decision.
 */
export type AuditLogEntry = {
  id: string;
  timestamp: number;
  requestId: string;
  requestUrl: string;
  tenantId: string;
  environment: string;
  findingId: string;
  ruleId: string;
  severity: DynamicFinding["severity"];
  confidence: number;
  intendedAction: RuntimeAction;
  appliedAction: RuntimeAction;
  enforcementMode: EnforcementMode;
  enforced: boolean;
  canaryMatched: boolean;
  policyRuleId?: string;
  reason: string;
};

export type RuntimeEventType = "finding" | "audit";

export type RuntimeEvent = {
  id: string;
  type: RuntimeEventType;
  partitionKey: string;
  timestamp: number;
  payload: DynamicFinding | AuditLogEntry;
  attempt: number;
};

export type RuntimeEventPipelineConfig = {
  workerCount?: number;
  maxQueueSize?: number;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  onDeadLetter?: (event: RuntimeEvent, error: Error) => void | Promise<void>;
};

export type RuntimeEventPipelineMetrics = {
  workerCount: number;
  maxQueueSize: number;
  peakQueueDepth: number;
  enqueued: number;
  processed: number;
  retries: number;
  deadLetters: number;
  backpressureRejects: number;
};

/**
 * Runtime request metadata captured by SDK middleware.
 */
export type CapturedRequest = {
  id: string; // Unique request identifier
  tenantId?: string; // Tenant identifier for isolation and access controls
  timestamp: number; // Unix timestamp (ms)
  method: string; // HTTP method (POST, GET, etc)
  url: string; // Full request URL
  headers: Record<string, string>; // Request headers (select few for safety)
  body?: unknown; // Request body (user prompt, etc) - optional if not captured
  bodySize?: number; // Size of body in bytes
};

/**
 * Runtime response metadata captured by SDK middleware.
 */
export type CapturedResponse = {
  statusCode: number; // HTTP status code
  headers: Record<string, string>; // Response headers
  body?: unknown; // Response body (model output, etc) - optional if not captured
  bodySize?: number; // Size of body in bytes
  durationMs: number; // Time to receive response (ms)
};

/**
 * Model/LLM metadata for context during evaluation.
 */
export type ModelMetadata = {
  name: string; // Model name (e.g., "gpt-4", "claude-3")
  version?: string; // Model version
  provider?: string; // Provider name (e.g., "openai", "anthropic")
  temperature?: number; // Temperature setting
  maxTokens?: number; // Max tokens setting
  costPerRequest?: number; // Optional: cost tracking
};

/**
 * Complete runtime context for a single request/response cycle.
 */
export type RuntimeContext = {
  request: CapturedRequest;
  response: CapturedResponse;
  model: ModelMetadata;
  executionStartMs: number; // When evaluation started
  evaluationDeadlineMs: number; // When to stop evaluating (startMs + timeoutMs)
};

/**
 * A finding emitted by dynamic rule evaluation.
 * Uses canonical FindingSchema structure for consistency.
 */
export type DynamicFinding = {
  id: string;
  ruleId: string;
  engineType: "dynamic";
  
  // Request context (no file location for runtime)
  requestId: string;
  requestUrl: string;
  tenantId: string;
  timestamp: number;
  
  // Rule metadata
  ruleName: string;
  category:
    | "prompt-injection"
    | "sensitive-data"
    | "api-key-leak"
    | "unsafe-output"
    | "ai-runtime-abuse";
  severity: "low" | "medium" | "high" | "critical";
  
  // Evidence
  message: string;
  evidence?: string; // The problematic text/behavior
  confidence: number; // 0-1 confidence score
  
  // Remediation
  fixSuggestion: string;
  
  // Metadata
  pluginId: string;
  modelName: string;
  version: {
    major: number;
    minor: number;
    patch: number;
  };

  /**
   * Runtime decision metadata generated by policy/action engine.
   */
  actionDecision?: ActionDecision;
};

/**
 * SDK runtime statistics.
 */
export type SDKStats = {
  requestsEvaluated: number;
  requestsSkipped: number;
  totalFindingsEmitted: number;
  totalEvaluationTimeMs: number;
  averageEvaluationTimeMs: number;
  maxEvaluationTimeMs: number;
  errorCount: number;
  retentionDeletes: number;
  accessDeniedCount: number;
  lastError?: string;
};
