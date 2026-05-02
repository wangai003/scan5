import type {
  ActionDecision,
  CanaryConfig,
  DynamicFinding,
  EnforcementMode,
  PolicyResolution,
  RuntimeAction,
} from "./types";

type ActionDecisionContext = {
  requestId: string;
  requestUrl: string;
};

const ENFORCING_ACTIONS = new Set<RuntimeAction>(["redact", "block", "rate-limit"]);

/**
 * Applies rollout policy controls to a policy resolution.
 */
export class ActionDecisionEngine {
  private readonly mode: EnforcementMode;
  private readonly canary: Required<CanaryConfig>;

  constructor(mode: EnforcementMode = "dry-run", canary?: CanaryConfig) {
    this.mode = mode;
    this.canary = {
      percentage: clampPercent(canary?.percentage ?? 0),
      routes: [...(canary?.routes ?? [])],
      seed: canary?.seed ?? "ai-guard",
    };
  }

  decide(resolution: PolicyResolution, context: ActionDecisionContext): ActionDecision {
    const intendedAction = resolution.action;
    const isEnforcingAction = ENFORCING_ACTIONS.has(intendedAction);

    if (!isEnforcingAction) {
      return {
        intendedAction,
        appliedAction: intendedAction,
        enforced: false,
        enforcementMode: this.mode,
        canaryMatched: false,
        policyRuleId: resolution.policyRuleId,
        reason: `${resolution.reason}; non-enforcing action`,
      };
    }

    if (this.mode === "dry-run") {
      return {
        intendedAction,
        appliedAction: "observe",
        enforced: false,
        enforcementMode: this.mode,
        canaryMatched: false,
        policyRuleId: resolution.policyRuleId,
        reason: `${resolution.reason}; dry-run mode forced observe`,
      };
    }

    if (this.mode === "enforce") {
      return {
        intendedAction,
        appliedAction: intendedAction,
        enforced: true,
        enforcementMode: this.mode,
        canaryMatched: false,
        policyRuleId: resolution.policyRuleId,
        reason: `${resolution.reason}; enforce mode applied action`,
      };
    }

    const canaryMatched = this.isCanaryRequest(context);
    if (!canaryMatched) {
      return {
        intendedAction,
        appliedAction: "observe",
        enforced: false,
        enforcementMode: this.mode,
        canaryMatched,
        policyRuleId: resolution.policyRuleId,
        reason: `${resolution.reason}; canary mode skipped enforcement`,
      };
    }

    return {
      intendedAction,
      appliedAction: intendedAction,
      enforced: true,
      enforcementMode: this.mode,
      canaryMatched,
      policyRuleId: resolution.policyRuleId,
      reason: `${resolution.reason}; canary mode applied action`,
    };
  }

  private isCanaryRequest(context: ActionDecisionContext): boolean {
    const route = normalizeRoute(context.requestUrl);
    const routeMatch = this.canary.routes.some((pattern) => wildcardMatch(route, pattern));
    if (routeMatch) {
      return true;
    }

    if (this.canary.percentage <= 0) {
      return false;
    }

    if (this.canary.percentage >= 100) {
      return true;
    }

    const bucket = hashToPercent(`${this.canary.seed}:${context.requestId}:${route}`);
    return bucket < this.canary.percentage;
  }
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function normalizeRoute(requestUrl: string): string {
  try {
    return new URL(requestUrl).pathname || "/";
  } catch {
    const withoutQuery = requestUrl.split("?")[0] ?? "";
    return withoutQuery.length > 0 ? withoutQuery : "/";
  }
}

function wildcardMatch(input: string, pattern: string): boolean {
  if (pattern === "*") {
    return true;
  }
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`^${escaped.replace(/\*/g, ".*")}$`);
  return regex.test(input);
}

function hashToPercent(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 100;
}

export function buildAuditEntry(
  finding: DynamicFinding,
  decision: ActionDecision,
  environment: string
): {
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
} {
  return {
    id: `${finding.id}:decision`,
    timestamp: finding.timestamp,
    requestId: finding.requestId,
    requestUrl: finding.requestUrl,
    tenantId: finding.tenantId,
    environment,
    findingId: finding.id,
    ruleId: finding.ruleId,
    severity: finding.severity,
    confidence: finding.confidence,
    intendedAction: decision.intendedAction,
    appliedAction: decision.appliedAction,
    enforcementMode: decision.enforcementMode,
    enforced: decision.enforced,
    canaryMatched: decision.canaryMatched,
    policyRuleId: decision.policyRuleId,
    reason: decision.reason,
  };
}
