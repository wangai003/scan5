import type {
  DynamicFinding,
  PolicyResolution,
  RuntimePolicyConfig,
  RuntimePolicyRule,
} from "./types";

type RuntimePolicyContext = {
  requestUrl: string;
  environment: string;
};

const severityRank: Record<DynamicFinding["severity"], number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

/**
 * Resolves policy action for a finding.
 * Rule selection is deterministic via priority desc + declaration order.
 */
export class PolicyEvaluator {
  private readonly defaultAction: NonNullable<RuntimePolicyConfig["defaultAction"]>;
  private readonly rules: RuntimePolicyRule[];

  constructor(policy?: RuntimePolicyConfig) {
    this.defaultAction = policy?.defaultAction ?? "observe";
    this.rules = [...(policy?.rules ?? [])]
      .map((rule, index) => ({ ...rule, priority: rule.priority ?? 0, __index: index }))
      .sort((left, right) => {
        const priorityDiff = (right.priority ?? 0) - (left.priority ?? 0);
        if (priorityDiff !== 0) {
          return priorityDiff;
        }
        return (left.__index ?? 0) - (right.__index ?? 0);
      })
      .map(({ __index, ...rule }) => rule);
  }

  resolve(
    finding: DynamicFinding,
    context: RuntimePolicyContext
  ): PolicyResolution {
    for (const rule of this.rules) {
      if (matchesRule(rule, finding, context)) {
        return {
          action: rule.action,
          policyRuleId: rule.id,
          reason: `Matched policy rule ${rule.id}`,
        };
      }
    }

    return {
      action: this.defaultAction,
      reason: "No policy rule matched; using default action",
    };
  }
}

function matchesRule(
  rule: RuntimePolicyRule,
  finding: DynamicFinding,
  context: RuntimePolicyContext
): boolean {
  if (rule.minimumSeverity) {
    if (severityRank[finding.severity] < severityRank[rule.minimumSeverity]) {
      return false;
    }
  }

  if (typeof rule.minimumConfidence === "number") {
    if (finding.confidence < rule.minimumConfidence) {
      return false;
    }
  }

  if (rule.environments && rule.environments.length > 0) {
    const normalizedEnvironment = context.environment.toLowerCase();
    const match = rule.environments.some(
      (environment) => environment.toLowerCase() === normalizedEnvironment
    );
    if (!match) {
      return false;
    }
  }

  if (rule.routes && rule.routes.length > 0) {
    const route = normalizeRoute(context.requestUrl);
    const match = rule.routes.some((pattern) => wildcardMatch(route, pattern));
    if (!match) {
      return false;
    }
  }

  return true;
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
