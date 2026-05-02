import test from "node:test";
import assert from "node:assert/strict";
import { DynamicEvaluator } from "../../sdk/dynamic-evaluator";
import { ActionDecisionEngine } from "../../sdk/action-decision-engine";
import { PolicyEvaluator } from "../../sdk/policy-evaluator";
import type { DynamicRuleDefinition } from "../../sdk/dynamic-rules";
import type { DynamicFinding, RuntimeContext } from "../../sdk/types";

function createFinding(overrides: Partial<DynamicFinding> = {}): DynamicFinding {
  return {
    id: "f1",
    ruleId: "rule-1",
    engineType: "dynamic",
    requestId: "req-1",
    requestUrl: "https://api.example.com/v1/chat",
    tenantId: "tenant-a",
    timestamp: 1700000000000,
    ruleName: "Test Rule",
    category: "prompt-injection",
    severity: "high",
    message: "Test finding",
    confidence: 0.91,
    fixSuggestion: "Test fix",
    pluginId: "test.plugin",
    modelName: "gpt-4",
    version: {
      major: 1,
      minor: 0,
      patch: 0,
    },
    ...overrides,
  };
}

test("Phase 4 Policy - resolves by severity, confidence, route, and environment", () => {
  const evaluator = new PolicyEvaluator({
    defaultAction: "observe",
    rules: [
      {
        id: "production-block-high",
        action: "block",
        minimumSeverity: "high",
        minimumConfidence: 0.8,
        routes: ["/v1/*"],
        environments: ["production"],
        priority: 10,
      },
    ],
  });

  const finding = createFinding();
  const matched = evaluator.resolve(finding, {
    requestUrl: "https://api.example.com/v1/chat",
    environment: "production",
  });
  assert.equal(matched.action, "block");
  assert.equal(matched.policyRuleId, "production-block-high");

  const noMatchEnvironment = evaluator.resolve(finding, {
    requestUrl: "https://api.example.com/v1/chat",
    environment: "staging",
  });
  assert.equal(noMatchEnvironment.action, "observe");

  const noMatchConfidence = evaluator.resolve(
    createFinding({ confidence: 0.2 }),
    {
      requestUrl: "https://api.example.com/v1/chat",
      environment: "production",
    }
  );
  assert.equal(noMatchConfidence.action, "observe");
});

test("Phase 4 Action - dry-run is globally safe", () => {
  const engine = new ActionDecisionEngine("dry-run");
  const decision = engine.decide(
    {
      action: "block",
      policyRuleId: "r1",
      reason: "matched",
    },
    {
      requestId: "req-123",
      requestUrl: "https://api.example.com/v1/chat",
    }
  );

  assert.equal(decision.intendedAction, "block");
  assert.equal(decision.appliedAction, "observe");
  assert.equal(decision.enforced, false);
  assert.equal(decision.enforcementMode, "dry-run");
});

test("Phase 4 Action - canary rollout supports route and deterministic percentage", () => {
  const byRoute = new ActionDecisionEngine("canary", {
    percentage: 0,
    routes: ["/sensitive/*"],
    seed: "seed-a",
  });
  const routeDecision = byRoute.decide(
    {
      action: "redact",
      reason: "route policy",
    },
    {
      requestId: "req-any",
      requestUrl: "https://api.example.com/sensitive/profile",
    }
  );
  assert.equal(routeDecision.appliedAction, "redact");
  assert.equal(routeDecision.enforced, true);
  assert.equal(routeDecision.canaryMatched, true);

  const deterministicEngine = new ActionDecisionEngine("canary", {
    percentage: 37,
    seed: "stable-seed",
  });
  const one = deterministicEngine.decide(
    {
      action: "block",
      reason: "policy",
    },
    {
      requestId: "req-deterministic",
      requestUrl: "https://api.example.com/v1/chat",
    }
  );
  const two = deterministicEngine.decide(
    {
      action: "block",
      reason: "policy",
    },
    {
      requestId: "req-deterministic",
      requestUrl: "https://api.example.com/v1/chat",
    }
  );

  assert.deepEqual(one, two);
});

test("Phase 4 Audit - evaluator emits audit entry for each decision", async () => {
  const capturedAudit: string[] = [];
  const rule: DynamicRuleDefinition = {
    id: "dynamic-test-rule",
    category: "prompt-injection",
    severity: "critical",
    name: "Dynamic Test Rule",
    description: "Always emits one match",
    fixSuggestion: "None",
    version: { major: 1, minor: 0, patch: 0 },
    compatibility: { minEngineVersion: { major: 1, minor: 0, patch: 0 } },
    supportsStatic: false,
    supportsDynamic: true,
    evaluateDynamic: () => [
      {
        start: 0,
        end: 4,
        evidence: "test",
        confidence: 0.99,
        message: "Detected",
      },
    ],
  };

  const evaluator = new DynamicEvaluator([rule], {
    environment: "production",
    enforcementMode: "dry-run",
    policy: {
      defaultAction: "observe",
      rules: [
        {
          id: "critical-prod-block",
          action: "block",
          minimumSeverity: "critical",
          minimumConfidence: 0.9,
          environments: ["production"],
        },
      ],
    },
    onAuditLog: (entry) => {
      capturedAudit.push(`${entry.findingId}:${entry.appliedAction}`);
    },
  });

  const context: RuntimeContext = {
    request: {
      id: "req-audit",
      timestamp: Date.now(),
      method: "POST",
      url: "https://api.example.com/v1/chat",
      headers: {},
      body: "hello",
      bodySize: 5,
    },
    response: {
      statusCode: 200,
      headers: {},
      body: "world",
      bodySize: 5,
      durationMs: 3,
    },
    model: {
      name: "gpt-4",
      provider: "openai",
    },
    executionStartMs: performance.now(),
    evaluationDeadlineMs: performance.now() + 100,
  };

  const findings = await evaluator.evaluate(context);
  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.actionDecision?.intendedAction, "block");
  assert.equal(findings[0]?.actionDecision?.appliedAction, "observe");

  const auditEntries = evaluator.getAuditLogEntries();
  assert.equal(auditEntries.length, 1);
  assert.equal(auditEntries[0]?.requestId, "req-audit");
  assert.equal(auditEntries[0]?.intendedAction, "block");
  assert.equal(auditEntries[0]?.appliedAction, "observe");
  assert.equal(capturedAudit.length, 1);
});
