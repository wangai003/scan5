import test from "node:test";
import assert from "node:assert/strict";
import {
  validateVersion,
  compareVersions,
  satisfiesConstraint,
  validateRuleDefinition,
  validateFinding,
} from "../../contracts/validators";
import {
  CURRENT_CONTRACT_VERSION,
  isRuleCompatible,
  areVersionsCompatible,
  formatVersion,
  parseVersion,
  checkRuleCompatibility,
} from "../../contracts/versioning";
import type {
  VersionMetadata,
  RuleDefinition,
  FindingSchema,
  CompatibilityConstraint,
} from "../../contracts";

test("VersionMetadata validation - valid version", () => {
  const version: VersionMetadata = {
    major: 1,
    minor: 2,
    patch: 3,
  };

  const result = validateVersion(version);
  assert.equal(result.isValid, true);
  assert.equal(result.errors.length, 0);
});

test("VersionMetadata validation - invalid type", () => {
  const result = validateVersion("1.2.3");
  assert.equal(result.isValid, false);
  assert.ok(result.errors.length > 0);
  assert.equal(result.errors[0], "Version must be an object");
});

test("VersionMetadata validation - missing major", () => {
  const result = validateVersion({
    minor: 2,
    patch: 3,
  });
  assert.equal(result.isValid, false);
  assert.ok(result.errors.some((e) => e.includes("major")));
});

test("VersionMetadata validation - negative versions", () => {
  const result = validateVersion({
    major: -1,
    minor: 2,
    patch: 3,
  });
  assert.equal(result.isValid, false);
  assert.ok(result.errors.some((e) => e.includes("major")));
});

test("VersionMetadata validation - non-integer versions", () => {
  const result = validateVersion({
    major: 1.5,
    minor: 2,
    patch: 3,
  });
  assert.equal(result.isValid, false);
  assert.ok(result.errors.some((e) => e.includes("major")));
});

test("compareVersions - equal versions", () => {
  const v1: VersionMetadata = { major: 1, minor: 2, patch: 3 };
  const v2: VersionMetadata = { major: 1, minor: 2, patch: 3 };
  assert.equal(compareVersions(v1, v2), 0);
});

test("compareVersions - v1 greater (major)", () => {
  const v1: VersionMetadata = { major: 2, minor: 0, patch: 0 };
  const v2: VersionMetadata = { major: 1, minor: 9, patch: 9 };
  assert.equal(compareVersions(v1, v2), 1);
});

test("compareVersions - v1 less (patch)", () => {
  const v1: VersionMetadata = { major: 1, minor: 2, patch: 2 };
  const v2: VersionMetadata = { major: 1, minor: 2, patch: 3 };
  assert.equal(compareVersions(v1, v2), -1);
});

test("satisfiesConstraint - valid constraint", () => {
  const version: VersionMetadata = { major: 1, minor: 5, patch: 0 };
  const constraint: CompatibilityConstraint = {
    minEngineVersion: { major: 1, minor: 0, patch: 0 },
  };
  assert.equal(satisfiesConstraint(version, constraint), true);
});

test("satisfiesConstraint - below minimum", () => {
  const version: VersionMetadata = { major: 0, minor: 9, patch: 9 };
  const constraint: CompatibilityConstraint = {
    minEngineVersion: { major: 1, minor: 0, patch: 0 },
  };
  assert.equal(satisfiesConstraint(version, constraint), false);
});

test("satisfiesConstraint - above maximum", () => {
  const version: VersionMetadata = { major: 2, minor: 0, patch: 0 };
  const constraint: CompatibilityConstraint = {
    minEngineVersion: { major: 1, minor: 0, patch: 0 },
    maxEngineVersion: { major: 1, minor: 9, patch: 9 },
  };
  assert.equal(satisfiesConstraint(version, constraint), false);
});

test("satisfiesConstraint - deprecated rule", () => {
  const version: VersionMetadata = { major: 1, minor: 0, patch: 0 };
  const constraint: CompatibilityConstraint = {
    minEngineVersion: { major: 1, minor: 0, patch: 0 },
    deprecated: true,
  };
  assert.equal(satisfiesConstraint(version, constraint), false);
});

test("RuleDefinition validation - valid rule", () => {
  const rule: RuleDefinition = {
    id: "test-rule-1",
    name: "Test Rule",
    description: "A test rule",
    fixSuggestion: "Fix it",
    category: "prompt-injection",
    severity: "high",
    version: { major: 1, minor: 0, patch: 0 },
    compatibility: {
      minEngineVersion: { major: 1, minor: 0, patch: 0 },
    },
    supportsStatic: true,
    supportsDynamic: false,
  };

  const result = validateRuleDefinition(rule);
  assert.equal(result.isValid, true);
  assert.equal(result.errors.length, 0);
});

test("RuleDefinition validation - missing required fields", () => {
  const rule = {
    id: "",
    name: "Test Rule",
  };

  const result = validateRuleDefinition(rule);
  assert.equal(result.isValid, false);
  assert.ok(result.errors.some((e) => e.includes("id")));
  assert.ok(result.errors.some((e) => e.includes("description")));
});

test("RuleDefinition validation - invalid category", () => {
  const rule = {
    id: "test-rule",
    name: "Test Rule",
    description: "Test",
    fixSuggestion: "Fix",
    category: "invalid-category",
    severity: "high",
    version: { major: 1, minor: 0, patch: 0 },
    compatibility: {
      minEngineVersion: { major: 1, minor: 0, patch: 0 },
    },
    supportsStatic: true,
    supportsDynamic: false,
  };

  const result = validateRuleDefinition(rule);
  assert.equal(result.isValid, false);
  assert.ok(result.errors.some((e) => e.includes("category")));
});

test("RuleDefinition validation - invalid severity", () => {
  const rule = {
    id: "test-rule",
    name: "Test Rule",
    description: "Test",
    fixSuggestion: "Fix",
    category: "prompt-injection",
    severity: "super-critical", // invalid
    version: { major: 1, minor: 0, patch: 0 },
    compatibility: {
      minEngineVersion: { major: 1, minor: 0, patch: 0 },
    },
    supportsStatic: true,
    supportsDynamic: false,
  };

  const result = validateRuleDefinition(rule);
  assert.equal(result.isValid, false);
  assert.ok(result.errors.some((e) => e.includes("severity")));
});

test("RuleDefinition validation - requires at least one engine support", () => {
  const rule = {
    id: "test-rule",
    name: "Test Rule",
    description: "Test",
    fixSuggestion: "Fix",
    category: "prompt-injection",
    severity: "high",
    version: { major: 1, minor: 0, patch: 0 },
    compatibility: {
      minEngineVersion: { major: 1, minor: 0, patch: 0 },
    },
    supportsStatic: false,
    supportsDynamic: false,
  };

  const result = validateRuleDefinition(rule);
  assert.equal(result.isValid, false);
  assert.ok(
    result.errors.some((e) =>
      e.includes("must support at least one engine type")
    )
  );
});

test("RuleDefinition validation - valid optional fields", () => {
  const rule: RuleDefinition = {
    id: "test-rule-2",
    name: "Test Rule",
    description: "A test rule",
    fixSuggestion: "Fix it",
    category: "sensitive-data",
    severity: "critical",
    version: { major: 1, minor: 0, patch: 0 },
    compatibility: {
      minEngineVersion: { major: 1, minor: 0, patch: 0 },
    },
    supportsStatic: true,
    supportsDynamic: true,
    requiresAnyTerms: ["secret", "password"],
    requiresAllTerms: ["env", "var"],
    tags: ["test", "important"],
    references: ["https://example.com"],
  };

  const result = validateRuleDefinition(rule);
  assert.equal(result.isValid, true);
  assert.equal(result.errors.length, 0);
});

test("RuleDefinition validation - deprecated rule warning", () => {
  const rule: RuleDefinition = {
    id: "deprecated-rule",
    name: "Deprecated Rule",
    description: "A deprecated rule",
    fixSuggestion: "Use new rule instead",
    category: "api-key-leak",
    severity: "high",
    version: { major: 1, minor: 0, patch: 0 },
    compatibility: {
      minEngineVersion: { major: 1, minor: 0, patch: 0 },
      deprecated: true,
    },
    supportsStatic: true,
    supportsDynamic: false,
  };

  const result = validateRuleDefinition(rule);
  assert.equal(result.isValid, true);
  assert.ok(result.warnings && result.warnings.length > 0);
});

test("FindingSchema validation - valid finding", () => {
  const finding: FindingSchema = {
    id: "finding-1",
    ruleId: "test-rule",
    engineType: "static",
    filePath: "src/test.js",
    line: 10,
    column: 5,
    ruleName: "Test Rule",
    description: "Found a test issue",
    category: "prompt-injection",
    severity: "high",
    message: "This is a test finding",
    confidence: 0.95,
    fixSuggestion: "Fix it by doing X",
    pluginId: "builtin.test",
    timestamp: Date.now(),
    version: { major: 1, minor: 0, patch: 0 },
  };

  const result = validateFinding(finding);
  assert.equal(result.isValid, true);
  assert.equal(result.errors.length, 0);
});

test("FindingSchema validation - dynamic finding without location", () => {
  const finding: FindingSchema = {
    id: "finding-2",
    ruleId: "test-rule",
    engineType: "dynamic",
    ruleName: "Test Rule",
    description: "Found a dynamic issue",
    category: "unsafe-output",
    severity: "medium",
    message: "This is a dynamic finding",
    confidence: 0.85,
    fixSuggestion: "Fix it",
    pluginId: "builtin.test",
    timestamp: Date.now(),
    version: { major: 1, minor: 0, patch: 0 },
  };

  const result = validateFinding(finding);
  assert.equal(result.isValid, true);
});

test("FindingSchema validation - missing required fields", () => {
  const finding = {
    id: "",
    ruleId: "test-rule",
    ruleName: "Test Rule",
    severity: "high",
  };

  const result = validateFinding(finding);
  assert.equal(result.isValid, false);
  assert.ok(result.errors.some((e) => e.includes("id")));
  assert.ok(result.errors.some((e) => e.includes("engineType")));
});

test("FindingSchema validation - invalid confidence", () => {
  const finding = {
    id: "finding-3",
    ruleId: "test-rule",
    engineType: "static",
    ruleName: "Test Rule",
    description: "Found an issue",
    category: "prompt-injection",
    severity: "high",
    message: "This is a finding",
    confidence: 1.5, // invalid
    fixSuggestion: "Fix it",
    pluginId: "builtin.test",
    timestamp: Date.now(),
    version: { major: 1, minor: 0, patch: 0 },
  };

  const result = validateFinding(finding);
  assert.equal(result.isValid, false);
  assert.ok(result.errors.some((e) => e.includes("confidence")));
});

test("formatVersion - basic formatting", () => {
  const version: VersionMetadata = { major: 1, minor: 2, patch: 3 };
  assert.equal(formatVersion(version), "1.2.3");
});

test("parseVersion - valid version string", () => {
  const version = parseVersion("1.2.3");
  assert.notEqual(version, null);
  assert.equal(version?.major, 1);
  assert.equal(version?.minor, 2);
  assert.equal(version?.patch, 3);
});

test("parseVersion - invalid version string", () => {
  assert.equal(parseVersion("invalid"), null);
  assert.equal(parseVersion("1.2"), null);
  assert.equal(parseVersion("1.2.3.4"), null);
});

test("ishRuleCompatible - compatible rule", () => {
  const constraint: CompatibilityConstraint = {
    minEngineVersion: { major: 0, minor: 0, patch: 0 },
  };
  assert.equal(isRuleCompatible(constraint), true);
});

test("isRuleCompatible - incompatible rule (below minimum)", () => {
  const constraint: CompatibilityConstraint = {
    minEngineVersion: { major: 999, minor: 0, patch: 0 },
  };
  assert.equal(isRuleCompatible(constraint), false);
});

test("areVersionsCompatible - same major version", () => {
  const v1: VersionMetadata = { major: 1, minor: 0, patch: 0 };
  const v2: VersionMetadata = { major: 1, minor: 5, patch: 3 };
  assert.equal(areVersionsCompatible(v1, v2), true);
});

test("areVersionsCompatible - different major version", () => {
  const v1: VersionMetadata = { major: 1, minor: 0, patch: 0 };
  const v2: VersionMetadata = { major: 2, minor: 0, patch: 0 };
  assert.equal(areVersionsCompatible(v1, v2), false);
});

test("checkRuleCompatibility - detailed status (compatible)", () => {
  const constraint: CompatibilityConstraint = {
    minEngineVersion: { major: 0, minor: 0, patch: 0 },
  };
  const status = checkRuleCompatibility(constraint);
  assert.equal(status.compatible, true);
  assert.ok(status.reason.length > 0);
});

test("checkRuleCompatibility - detailed status (deprecated)", () => {
  const constraint: CompatibilityConstraint = {
    minEngineVersion: { major: 1, minor: 0, patch: 0 },
    deprecated: true,
    deprecationNotes: "Use new-rule instead",
  };
  const status = checkRuleCompatibility(constraint);
  assert.equal(status.compatible, false);
  assert.equal(status.reason, "Use new-rule instead");
});

test("checkRuleCompatibility - below minimum version", () => {
  const constraint: CompatibilityConstraint = {
    minEngineVersion: { major: 999, minor: 999, patch: 999 },
  };
  const status = checkRuleCompatibility(constraint);
  assert.equal(status.compatible, false);
  assert.ok(status.reason.includes("below minimum"));
});

test("checkRuleCompatibility - above maximum version", () => {
  const constraint: CompatibilityConstraint = {
    minEngineVersion: { major: 0, minor: 0, patch: 0 },
    maxEngineVersion: { major: 0, minor: 5, patch: 0 },
  };
  const status = checkRuleCompatibility(constraint);
  assert.equal(status.compatible, false);
  assert.ok(status.reason.includes("exceeds maximum"));
});

test("Contract invariant - version ordering", () => {
  const versions: VersionMetadata[] = [
    { major: 1, minor: 0, patch: 0 },
    { major: 1, minor: 1, patch: 0 },
    { major: 1, minor: 1, patch: 1 },
    { major: 2, minor: 0, patch: 0 },
  ];

  for (let i = 0; i < versions.length - 1; i += 1) {
    const current = versions[i];
    const next = versions[i + 1];
    if (!current || !next) {
      continue;
    }
    assert.equal(
      compareVersions(current, next),
      -1,
      `${formatVersion(current)} should be < ${formatVersion(next)}`
    );
  }
});

test("Contract invariant - rule definition immutability", () => {
  const rule: RuleDefinition = {
    id: "immutable-rule",
    name: "Immutable Rule",
    description: "A rule",
    fixSuggestion: "Fix",
    category: "prompt-injection",
    severity: "high",
    version: { major: 1, minor: 0, patch: 0 },
    compatibility: {
      minEngineVersion: { major: 1, minor: 0, patch: 0 },
    },
    supportsStatic: true,
    supportsDynamic: false,
  };

  // Rule should remain valid after multiple validations
  const result1 = validateRuleDefinition(rule);
  const result2 = validateRuleDefinition(rule);

  assert.equal(result1.isValid, result2.isValid);
  assert.deepEqual(result1.errors, result2.errors);
});

test("Contract invariant - finding schema stability", () => {
  const finding: FindingSchema = {
    id: "stable-finding",
    ruleId: "test-rule",
    engineType: "static",
    filePath: "test.js",
    line: 1,
    column: 1,
    ruleName: "Test",
    description: "Test",
    category: "prompt-injection",
    severity: "high",
    message: "Test",
    confidence: 0.5,
    fixSuggestion: "Fix",
    pluginId: "test",
    timestamp: 1234567890,
    version: { major: 1, minor: 0, patch: 0 },
  };

  // Finding should remain valid after multiple validations
  const result1 = validateFinding(finding);
  const result2 = validateFinding(finding);

  assert.equal(result1.isValid, result2.isValid);
  assert.deepEqual(result1.errors, result2.errors);
});

test("CURRENT_CONTRACT_VERSION is stable", () => {
  const version = CURRENT_CONTRACT_VERSION;
  assert.equal(typeof version.major, "number");
  assert.equal(typeof version.minor, "number");
  assert.equal(typeof version.patch, "number");
  assert.ok(version.major >= 0);
  assert.ok(version.minor >= 0);
  assert.ok(version.patch >= 0);
});
