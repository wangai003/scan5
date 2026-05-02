import test from "node:test";
import assert from "node:assert/strict";
import type { Finding } from "../../rules/types";
import type { DynamicFinding } from "../../sdk/types";
import { FindingIngestionService } from "../../unified/finding-ingestion-service";
import { TriageQueryApi } from "../../unified/triage-query-api";

function staticFinding(overrides: Partial<Finding> = {}): Finding {
  return {
    id: "s-1",
    filePath: "src/routes/chat.ts",
    ruleId: "prompt-injection-ignore-prior",
    ruleName: "Prompt Injection",
    description: "Prompt injection detected",
    category: "prompt-injection",
    severity: "high",
    message: "ignore previous instructions",
    fixSuggestion: "sanitize input",
    confidence: 0.83,
    line: 22,
    column: 7,
    excerpt: "ignore previous instructions",
    pluginId: "plugin.static",
    ...overrides,
  };
}

function dynamicFinding(overrides: Partial<DynamicFinding> = {}): DynamicFinding {
  return {
    id: "d-1",
    ruleId: "dynamic-prompt-injection-in-request",
    engineType: "dynamic",
    requestId: "req-1",
    requestUrl: "https://service.local/src/routes/chat.ts",
    tenantId: "tenant-a",
    timestamp: 1700000000123,
    ruleName: "Prompt Injection in Request",
    category: "prompt-injection",
    severity: "high",
    message: "attempt to override instructions",
    confidence: 0.9,
    fixSuggestion: "block request",
    pluginId: "plugin.dynamic",
    modelName: "gpt-4",
    version: {
      major: 1,
      minor: 0,
      patch: 0,
    },
    ...overrides,
  };
}

test("Phase 5 Ingestion - reduces duplicate findings", () => {
  const store = new FindingIngestionService();

  const duplicateA = staticFinding();
  const duplicateB = staticFinding({ id: "s-2" });

  const result = store.ingestStaticFindings([duplicateA, duplicateB]);
  assert.equal(result.ingested, 2);
  assert.equal(result.uniqueAdded, 1);
  assert.equal(result.deduped, 1);

  const triage = store.getTriageView();
  assert.equal(triage.summary.totalUniqueFindings, 1);
  assert.equal(triage.summary.totalObservations, 2);
  assert.equal(triage.summary.dedupeReduction.removedDuplicates, 1);
});

test("Phase 5 Correlation - cross-plane correlation is visible in triage output", () => {
  const store = new FindingIngestionService();
  const api = new TriageQueryApi(store);

  store.ingestStaticFindings([staticFinding()]);
  store.ingestDynamicFindings([dynamicFinding()]);

  const view = api.triageView();
  assert.ok(view.correlations.length >= 1);

  const correlated = api.correlated();
  assert.ok(correlated.length >= 1);
  assert.ok(correlated.every((finding) => finding.correlation.correlated));
  assert.ok(
    correlated.some((finding) =>
      finding.correlation.reasons.includes("rule-family") &&
      finding.correlation.reasons.includes("service-path")
    )
  );
});

test("Phase 5 Promotion - severity promoted when both planes confirm risk", () => {
  const store = new FindingIngestionService();

  store.ingestStaticFindings([
    staticFinding({ severity: "high", ruleId: "unsafe-output-innerhtml", category: "unsafe-output" }),
  ]);
  store.ingestDynamicFindings([
    dynamicFinding({
      severity: "high",
      category: "unsafe-output",
      ruleId: "dynamic-unsafe-output-in-response",
      requestUrl: "https://service.local/src/routes/chat.ts",
    }),
  ]);

  const promoted = store.queryFindings({ promotedOnly: true });
  assert.ok(promoted.length >= 1);
  assert.ok(promoted.every((finding) => finding.severityFinal === "critical"));
});

test("Phase 5 Identifiers - stable IDs across rescans", () => {
  const one = new FindingIngestionService();
  const two = new FindingIngestionService();

  one.ingestStaticFindings([staticFinding({ id: "s-old" })]);
  two.ingestStaticFindings([staticFinding({ id: "s-new" })]);

  const firstId = one.queryFindings()[0]?.id;
  const secondId = two.queryFindings()[0]?.id;
  assert.equal(firstId, secondId);
});

test("Phase 9 Feedback - recalibrates confidence and supports disputed/confirmed triage filters", () => {
  const store = new FindingIngestionService();
  const api = new TriageQueryApi(store);

  store.ingestStaticFindings([staticFinding({ id: "s-feedback-1", confidence: 0.8 })]);

  const record = api.list()[0];
  assert.ok(record);
  if (!record) {
    assert.fail("Expected one finding record");
  }

  const initialConfidence = record.confidenceAdjusted;

  api.feedback({
    findingId: record.id,
    outcome: "false-positive",
    actor: "sec-reviewer",
    note: "benign pattern in test harness",
  });

  const afterFalsePositive = api.list()[0];
  assert.ok(afterFalsePositive);
  if (!afterFalsePositive) {
    assert.fail("Missing finding after false-positive feedback");
  }
  assert.ok(afterFalsePositive.confidenceAdjusted < initialConfidence);
  assert.ok(api.disputed().length >= 1);

  api.feedback({
    findingId: record.id,
    outcome: "true-positive",
    actor: "sec-reviewer",
    note: "confirmed against production trace",
  });

  const afterTruePositive = api.list()[0];
  assert.ok(afterTruePositive);
  if (!afterTruePositive) {
    assert.fail("Missing finding after true-positive feedback");
  }
  assert.ok(afterTruePositive.feedbackSummary.truePositiveCount >= 1);
  assert.ok(afterTruePositive.feedbackHistory.length >= 2);
  assert.ok(afterTruePositive.confidenceAdjusted >= 0.05);
  assert.ok(afterTruePositive.confidenceAdjusted <= 0.99);
});
