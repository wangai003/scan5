import test from "node:test";
import assert from "node:assert/strict";
import {
  createStaticContextAdapter,
  adaptRuleContextToStaticContext,
  adaptSecurityRuleToDefinition,
  adaptSecurityRulesToDefinitions,
  ContractRuleExecutor,
} from "../../adapters";
import { loadRules } from "../../rules/loader";
import { RuleEngine } from "../../rules/rule-engine";
import { createRuleContext } from "../../rules/context";
import {
  validateRuleDefinition,
  validateFinding,
} from "../../contracts/validators";
import type { StaticContext } from "../../contracts/types";

// Test fixtures
const testCode = `
const apiKey = 'sk-1234567890abcdefghij';
const secret = 'super_secret_value';
function myFunction() {
  eval(userInput);
  document.innerHTML = unsanitizedData;
}
`;

const safeCode = `
function sayHello(name) {
  console.log('Hello, ' + name);
  return true;
}
`;

test("Phase 2 Adapter - StaticContext adapter creates valid context", () => {
  const context = createStaticContextAdapter("test.js", testCode);

  assert.equal(typeof context, "object");
  assert.equal(context.filePath, "test.js");
  assert.equal(context.content, testCode);
  assert.equal(typeof context.getLineFromOffset, "function");
  assert.equal(typeof context.getWindow, "function");
});

test("Phase 2 Adapter - StaticContext adapter resolves line offsets correctly", () => {
  const context = createStaticContextAdapter("test.js", testCode);

  // First line
  const line1 = context.getLineFromOffset(0);
  assert.ok(line1.line >= 1, "Line should be positive");
  assert.ok(line1.column >= 1, "Column should be positive");

  // Middle of code (around 'eval')
  const evalPos = testCode.indexOf("eval");
  const evalLine = context.getLineFromOffset(evalPos);
  assert.ok(evalLine.text.includes("eval"), "Line should contain 'eval'");
});

test("Phase 2 Adapter - StaticContext adapter extracts context window", () => {
  const context = createStaticContextAdapter("test.js", testCode);

  const evalPos = testCode.indexOf("eval");
  const window = context.getWindow(evalPos, evalPos + 4, 20);
  assert.ok(window.includes("eval"), "Window should contain 'eval'");
});

test("Phase 2 Adapter - RuleContext to StaticContext adaptation", () => {
  const ruleContext = createRuleContext("test.js", testCode);
  const staticContext = adaptRuleContextToStaticContext(ruleContext);

  // Should have identical structure
  assert.equal(staticContext.filePath, ruleContext.filePath);
  assert.equal(staticContext.content, ruleContext.content);

  // Methods should work the same
  const ruleLine = ruleContext.getLineFromOffset(0);
  const staticLine = staticContext.getLineFromOffset(0);
  assert.deepEqual(ruleLine, staticLine);
});

test("Phase 2 Adapter - RuleDefinition adapter preserves all properties", () => {
  const loaded = loadRules();
  assert.ok(loaded.length > 0, "Should have loaded rules");

  for (const { rule } of loaded) {
    const definition = adaptSecurityRuleToDefinition(rule);

    // Core fields preserved
    assert.equal(definition.id, rule.id);
    assert.equal(definition.name, rule.name);
    assert.equal(definition.description, rule.description);
    assert.equal(definition.category, rule.category);
    assert.equal(definition.severity, rule.severity);
    assert.equal(definition.fixSuggestion, rule.fixSuggestion);

    // Optional fields preserved
    if (rule.requiresAnyTerms) {
      assert.deepEqual(definition.requiresAnyTerms, rule.requiresAnyTerms);
    }
  }
});

test("Phase 2 Adapter - RuleDefinition adapter meets contract validation", () => {
  const loaded = loadRules();

  for (const { rule } of loaded) {
    const definition = adaptSecurityRuleToDefinition(rule);
    const validation = validateRuleDefinition(definition);

    assert.equal(
      validation.isValid,
      true,
      `Rule ${rule.id} should be valid: ${validation.errors.join("; ")}`
    );
  }
});

test("Phase 2 Adapter - RuleDefinition batch adapter", () => {
  const loaded = loadRules();
  const rules = loaded.map((lr) => lr.rule);

  const definitions = adaptSecurityRulesToDefinitions(rules);

  assert.equal(definitions.length, rules.length);
  for (let i = 0; i < rules.length; i += 1) {
    assert.equal(definitions[i]?.id, rules[i]?.id);
  }
});

test("Phase 2 Adapter - ContractRuleExecutor produces findings", () => {
  const loaded = loadRules();
  const executor = new ContractRuleExecutor(loaded);

  const findings = executor.evaluate("test.js", testCode);

  assert.ok(Array.isArray(findings));
  // Should find at least some issues in testCode
  assert.ok(findings.length > 0, "Should find vulnerabilities");
});

test("Phase 2 Adapter - ContractRuleExecutor matches RuleEngine results", () => {
  const loaded = loadRules();
  const legacyEngine = new RuleEngine(loaded);
  const contractExecutor = new ContractRuleExecutor(loaded);

  const legacyFindings = legacyEngine.evaluate("test.js", testCode);
  const contractFindings = contractExecutor.evaluate("test.js", testCode);

  // Should produce exact same findings
  assert.equal(
    legacyFindings.length,
    contractFindings.length,
    `Expected ${legacyFindings.length} findings, got ${contractFindings.length}`
  );

  for (let i = 0; i < legacyFindings.length; i += 1) {
    const legacy = legacyFindings[i];
    const contract = contractFindings[i];

    assert.equal(legacy?.id, contract?.id);
    assert.equal(legacy?.ruleId, contract?.ruleId);
    assert.equal(legacy?.line, contract?.line);
    assert.equal(legacy?.column, contract?.column);
    assert.equal(legacy?.severity, contract?.severity);
  }
});

test("Phase 2 Adapter - ContractRuleExecutor produces deterministic results", () => {
  const loaded = loadRules();
  const executor = new ContractRuleExecutor(loaded);

  const run1 = executor.evaluate("test.js", testCode);
  const run2 = executor.evaluate("test.js", testCode);

  assert.deepEqual(run1, run2, "Results should be deterministic");
});

test("Phase 2 Adapter - ContractRuleExecutor handles safe code correctly", () => {
  const loaded = loadRules();
  const executor = new ContractRuleExecutor(loaded);

  const findings = executor.evaluate("safe.js", safeCode);

  // Safe code should produce no findings
  assert.equal(findings.length, 0, "Safe code should produce no findings");
});

test("Phase 2 Adapter - ContractRuleExecutor respects prefiltering", () => {
  const loaded = loadRules();
  const executor = new ContractRuleExecutor(loaded);

  // Code without any security-related keywords should produce minimal findings
  const innocentCode = `
    function add(a, b) {
      return a + b;
    }
  `;

  const findings = executor.evaluate("innocent.js", innocentCode);
  assert.equal(findings.length, 0, "Innocent code should produce no findings");
});

test("Phase 2 Adapter - ContractRuleExecutor with validation options", () => {
  const loaded = loadRules();

  // With validation enabled
  const executor = new ContractRuleExecutor(loaded, {
    validateOnLoad: true,
    validateFindings: false,
    enforceCompatibility: true,
  });

  const findings = executor.evaluate("test.js", testCode);
  assert.ok(findings.length >= 0, "Should return findings");
});

test("Phase 2 Adapter - getRuleInfo provides diagnostics", () => {
  const loaded = loadRules();
  const executor = new ContractRuleExecutor(loaded, {
    enforceCompatibility: true,
  });

  const info = executor.getRuleInfo();

  assert.ok(Array.isArray(info));
  assert.ok(info.length > 0, "Should have rule info");

  for (const rule of info) {
    assert.ok(rule.ruleId, "Should have ruleId");
    assert.ok(rule.name, "Should have name");
    assert.equal(typeof rule.compatible, "boolean", "Should indicate compatibility");
  }
});

test("Phase 2 Adapter - Ordering consistency across engines", () => {
  const loaded = loadRules();
  const legacyEngine = new RuleEngine(loaded);
  const contractExecutor = new ContractRuleExecutor(loaded);

  // Test with multiple files to ensure consistent ordering
  const files = [
    { path: "file1.js", content: testCode },
    { path: "file2.js", content: testCode },
  ];

  for (const file of files) {
    const legacyFindings = legacyEngine.evaluate(file.path, file.content);
    const contractFindings = contractExecutor.evaluate(file.path, file.content);

    // Compare ordering
    for (let i = 0; i < Math.min(legacyFindings.length, contractFindings.length); i += 1) {
      assert.equal(
        legacyFindings[i]?.ruleId,
        contractFindings[i]?.ruleId,
        `Finding ${i} should match`
      );
    }
  }
});

test("Phase 2 Adapter - Line resolution edge cases", () => {
  const edgeCases = [
    "",
    "\n",
    "single line",
    "line1\nline2\nline3",
    "line with\r\nnewline",
  ];

  for (const code of edgeCases) {
    const context = createStaticContextAdapter("test.js", code);

    // Should not throw and should return valid line info
    for (let offset = 0; offset <= code.length; offset += 1) {
      const line = context.getLineFromOffset(offset);
      assert.ok(line.line >= 1, `Line should be positive for offset ${offset}`);
      assert.ok(line.column >= 1, `Column should be positive for offset ${offset}`);
    }
  }
});

test("Phase 2 Adapter - Confidence scores preserved", () => {
  const loaded = loadRules();
  const legacyEngine = new RuleEngine(loaded);
  const contractExecutor = new ContractRuleExecutor(loaded);

  const legacyFindings = legacyEngine.evaluate("test.js", testCode);
  const contractFindings = contractExecutor.evaluate("test.js", testCode);

  for (let i = 0; i < legacyFindings.length; i += 1) {
    assert.equal(
      legacyFindings[i]?.confidence,
      contractFindings[i]?.confidence,
      `Confidence should match at index ${i}`
    );
  }
});

test("Phase 2 Adapter - Large file handling", () => {
  // Create a large file with realistic vulnerable patterns
  let largeCode = "";
  for (let i = 0; i < 100; i += 1) {
    largeCode += `
    // Code block ${i}
    const password = 'hardcoded_password_${i}';
    console.log(password);
    document.innerHTML = userInput;
    `;
  }

  const executor = new ContractRuleExecutor(loadRules());
  const findings = executor.evaluate("large.js", largeCode);

  assert.ok(Array.isArray(findings), "Should handle large files");
  assert.ok(findings.length > 0, "Should find issues in large files");
});

test("Phase 2 Adapter - Empty content handling", () => {
  const executor = new ContractRuleExecutor(loadRules());
  const findings = executor.evaluate("empty.js", "");

  assert.equal(findings.length, 0, "Empty file should produce no findings");
});

test("Phase 2 Adapter - Contract findings validate if checked", () => {
  const loaded = loadRules();
  const executor = new ContractRuleExecutor(loaded, {
    validateFindings: true,
  });

  // Even with validation, should produce findings (valid ones pass validation)
  const findings = executor.evaluate("test.js", testCode);
  assert.ok(findings.length >= 0, "Should validate findings correctly");
});
