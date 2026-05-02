/**
 * AI Guard SDK - Public API
 * 
 * Main entry point for integrating dynamic security scanning into LLM applications.
 * Operates in observe-only mode with minimal performance impact.
 */

export { AIGuardSDK, getSDK, resetSDK } from "./ai-guard-sdk";
export { wrapOpenAIClient, aiGuardMiddleware } from "./middleware";
export { DynamicEvaluator } from "./dynamic-evaluator";
export { getBuiltinDynamicRules } from "./dynamic-rules";
export { PolicyEvaluator } from "./policy-evaluator";
export { ActionDecisionEngine } from "./action-decision-engine";
export { AuditLogPipeline } from "./audit-log-pipeline";
export { RuntimeEventPipeline } from "./runtime-event-pipeline";
export { PrivacyControls } from "./privacy-controls";
export { NoopAuditSink, FileAuditSink, CompositeAuditSink } from "./audit-sink";
export type { AuditSink, FileAuditSinkOptions } from "./audit-sink";

export type {
  // Config
  SDKConfig,
  // Request/Response
  CapturedRequest,
  CapturedResponse,
  ModelMetadata,
  RuntimeContext,
  // Findings
  DynamicFinding,
  RuntimeAction,
  EnforcementMode,
  RuntimePolicyRule,
  RuntimePolicyConfig,
  PolicyResolution,
  ActionDecision,
  AuditLogEntry,
  CanaryConfig,
  RuntimeEvent,
  RuntimeEventType,
  RuntimeEventPipelineConfig,
  RuntimeEventPipelineMetrics,
  PrivacyControlsConfig,
  RetentionPolicyConfig,
  TenantAccessControlConfig,
  AccessAuditEntry,
  TenantRole,
  // Statistics
  SDKStats,
} from "./types";
