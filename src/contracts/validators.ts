/**
 * Schema validators for canonical contracts.
 * Ensures that rule definitions and findings conform to contract invariants.
 */

import type {
  RuleDefinition,
  FindingSchema,
  VersionMetadata,
  CompatibilityConstraint,
  ValidationResult,
} from "./types";

/**
 * Validates a version metadata object.
 */
export function validateVersion(version: unknown): ValidationResult {
  const errors: string[] = [];

  if (!version || typeof version !== "object") {
    return {
      isValid: false,
      errors: ["Version must be an object"],
    };
  }

  const v = version as Record<string, unknown>;

  if (typeof v.major !== "number" || v.major < 0 || !Number.isInteger(v.major)) {
    errors.push("major must be a non-negative integer");
  }

  if (typeof v.minor !== "number" || v.minor < 0 || !Number.isInteger(v.minor)) {
    errors.push("minor must be a non-negative integer");
  }

  if (typeof v.patch !== "number" || v.patch < 0 || !Number.isInteger(v.patch)) {
    errors.push("patch must be a non-negative integer");
  }

  if (v.releaseDate !== undefined && typeof v.releaseDate !== "string") {
    errors.push("releaseDate must be a string if provided");
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

/**
 * Compares two versions: returns -1 if v1 < v2, 0 if equal, 1 if v1 > v2.
 */
export function compareVersions(v1: VersionMetadata, v2: VersionMetadata): number {
  if (v1.major !== v2.major) return v1.major - v2.major;
  if (v1.minor !== v2.minor) return v1.minor - v2.minor;
  return v1.patch - v2.patch;
}

/**
 * Checks if a version satisfies a compatibility constraint.
 */
export function satisfiesConstraint(
  version: VersionMetadata,
  constraint: CompatibilityConstraint
): boolean {
  if (constraint.deprecated) {
    return false;
  }

  if (compareVersions(version, constraint.minEngineVersion) < 0) {
    return false;
  }

  if (constraint.maxEngineVersion && compareVersions(version, constraint.maxEngineVersion) > 0) {
    return false;
  }

  return true;
}

/**
 * Validates a RuleDefinition against contract invariants.
 */
export function validateRuleDefinition(rule: unknown): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!rule || typeof rule !== "object") {
    return {
      isValid: false,
      errors: ["Rule must be an object"],
    };
  }

  const r = rule as Record<string, unknown>;

  // Core identification
  if (typeof r.id !== "string" || r.id.trim().length === 0) {
    errors.push("id must be a non-empty string");
  }

  if (typeof r.name !== "string" || r.name.trim().length === 0) {
    errors.push("name must be a non-empty string");
  }

  if (typeof r.description !== "string" || r.description.trim().length === 0) {
    errors.push("description must be a non-empty string");
  }

  if (typeof r.fixSuggestion !== "string" || r.fixSuggestion.trim().length === 0) {
    errors.push("fixSuggestion must be a non-empty string");
  }

  // Category validation
  const validCategories = [
    "prompt-injection",
    "sensitive-data",
    "api-key-leak",
    "unsafe-output",
    "ai-runtime-abuse",
  ];
  if (!validCategories.includes(String(r.category))) {
    errors.push(
      `category must be one of: ${validCategories.join(", ")}`
    );
  }

  // Severity validation
  const validSeverities = ["low", "medium", "high", "critical"];
  if (!validSeverities.includes(String(r.severity))) {
    errors.push(
      `severity must be one of: ${validSeverities.join(", ")}`
    );
  }

  // Versioning
  const versionResult = validateVersion(r.version);
  if (!versionResult.isValid) {
    errors.push(`version: ${versionResult.errors.join("; ")}`);
  }

  if (!r.compatibility || typeof r.compatibility !== "object") {
    errors.push("compatibility must be an object");
  } else {
    const c = r.compatibility as Record<string, unknown>;
    const minVersionResult = validateVersion(c.minEngineVersion);
    if (!minVersionResult.isValid) {
      errors.push(`compatibility.minEngineVersion: ${minVersionResult.errors.join("; ")}`);
    }

    if (
      c.maxEngineVersion !== undefined &&
      !validateVersion(c.maxEngineVersion).isValid
    ) {
      errors.push(
        `compatibility.maxEngineVersion: ${validateVersion(c.maxEngineVersion).errors.join("; ")}`
      );
    }

    if (c.deprecated !== undefined && typeof c.deprecated !== "boolean") {
      errors.push("compatibility.deprecated must be a boolean if provided");
    }

    if (c.deprecationNotes !== undefined && typeof c.deprecationNotes !== "string") {
      errors.push("compatibility.deprecationNotes must be a string if provided");
    }

    // Warn if deprecated
    if (c.deprecated === true && !c.deprecationNotes) {
      warnings.push("Deprecated rule should include deprecationNotes");
    }
  }

  // Execution hints
  if (r.requiresAnyTerms !== undefined) {
    if (!Array.isArray(r.requiresAnyTerms)) {
      errors.push("requiresAnyTerms must be an array if provided");
    } else if (!r.requiresAnyTerms.every((t) => typeof t === "string")) {
      errors.push("requiresAnyTerms must contain only strings");
    }
  }

  if (r.requiresAllTerms !== undefined) {
    if (!Array.isArray(r.requiresAllTerms)) {
      errors.push("requiresAllTerms must be an array if provided");
    } else if (!r.requiresAllTerms.every((t) => typeof t === "string")) {
      errors.push("requiresAllTerms must contain only strings");
    }
  }

  // Capabilities
  if (typeof r.supportsStatic !== "boolean") {
    errors.push("supportsStatic must be a boolean");
  }

  if (typeof r.supportsDynamic !== "boolean") {
    errors.push("supportsDynamic must be a boolean");
  }

  // At least one capability must be supported
  if (!r.supportsStatic && !r.supportsDynamic) {
    errors.push("Rule must support at least one engine type (supportsStatic or supportsDynamic)");
  }

  // Optional metadata
  if (r.tags !== undefined) {
    if (!Array.isArray(r.tags)) {
      errors.push("tags must be an array if provided");
    } else if (!r.tags.every((t) => typeof t === "string")) {
      errors.push("tags must contain only strings");
    }
  }

  if (r.references !== undefined) {
    if (!Array.isArray(r.references)) {
      errors.push("references must be an array if provided");
    } else if (!r.references.every((ref) => typeof ref === "string")) {
      errors.push("references must contain only strings");
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings: warnings.length > 0 ? warnings : undefined,
  };
}

/**
 * Validates a FindingSchema against contract invariants.
 */
export function validateFinding(finding: unknown): ValidationResult {
  const errors: string[] = [];

  if (!finding || typeof finding !== "object") {
    return {
      isValid: false,
      errors: ["Finding must be an object"],
    };
  }

  const f = finding as Record<string, unknown>;

  // Identification
  if (typeof f.id !== "string" || f.id.trim().length === 0) {
    errors.push("id must be a non-empty string");
  }

  if (typeof f.ruleId !== "string" || f.ruleId.trim().length === 0) {
    errors.push("ruleId must be a non-empty string");
  }

  // Engine type
  const validEngineTypes = ["static", "dynamic", "hybrid"];
  if (!validEngineTypes.includes(String(f.engineType))) {
    errors.push(`engineType must be one of: ${validEngineTypes.join(", ")}`);
  }

  // Static location (optional but if present must be valid)
  if (f.filePath !== undefined && typeof f.filePath !== "string") {
    errors.push("filePath must be a string if provided");
  }

  if (f.line !== undefined) {
    if (!Number.isInteger(f.line) || (f.line as number) < 1) {
      errors.push("line must be a positive integer if provided");
    }
  }

  if (f.column !== undefined) {
    if (!Number.isInteger(f.column) || (f.column as number) < 1) {
      errors.push("column must be a positive integer if provided");
    }
  }

  // Rule metadata
  if (typeof f.ruleName !== "string" || f.ruleName.trim().length === 0) {
    errors.push("ruleName must be a non-empty string");
  }

  if (typeof f.description !== "string" || f.description.trim().length === 0) {
    errors.push("description must be a non-empty string");
  }

  const validCategories = [
    "prompt-injection",
    "sensitive-data",
    "api-key-leak",
    "unsafe-output",
    "ai-runtime-abuse",
  ];
  if (!validCategories.includes(String(f.category))) {
    errors.push(
      `category must be one of: ${validCategories.join(", ")}`
    );
  }

  const validSeverities = ["low", "medium", "high", "critical"];
  if (!validSeverities.includes(String(f.severity))) {
    errors.push(
      `severity must be one of: ${validSeverities.join(", ")}`
    );
  }

  // Evidence and messaging
  if (typeof f.message !== "string" || f.message.trim().length === 0) {
    errors.push("message must be a non-empty string");
  }

  if (f.excerpt !== undefined && typeof f.excerpt !== "string") {
    errors.push("excerpt must be a string if provided");
  }

  if (f.evidence !== undefined && typeof f.evidence !== "string") {
    errors.push("evidence must be a string if provided");
  }

  // Confidence
  if (typeof f.confidence !== "number" || f.confidence < 0 || f.confidence > 1) {
    errors.push("confidence must be a number between 0 and 1");
  }

  // Remediation
  if (typeof f.fixSuggestion !== "string" || f.fixSuggestion.trim().length === 0) {
    errors.push("fixSuggestion must be a non-empty string");
  }

  // Execution metadata
  if (typeof f.pluginId !== "string" || f.pluginId.trim().length === 0) {
    errors.push("pluginId must be a non-empty string");
  }

  if (!Number.isInteger(f.timestamp) || (f.timestamp as number) < 0) {
    errors.push("timestamp must be a non-negative integer");
  }

  const versionResult = validateVersion(f.version);
  if (!versionResult.isValid) {
    errors.push(`version: ${versionResult.errors.join("; ")}`);
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}
