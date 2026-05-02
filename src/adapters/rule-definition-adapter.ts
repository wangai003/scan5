/**
 * Rule definition adapter that converts legacy SecurityRule to canonical RuleDefinition.
 * This adapter enables the static scanner to work with the contract layer.
 */

import type { SecurityRule } from "../rules/types";
import type { RuleDefinition } from "../contracts/types";
import {
  CURRENT_CONTRACT_VERSION,
  createMinimumVersionConstraint,
} from "../contracts/versioning";

/**
 * Converts a SecurityRule from the legacy static engine to a RuleDefinition contract.
 * This adapter maintains full fidelity: all properties are preserved from the original rule.
 *
 * @param rule The SecurityRule to adapt
 * @returns A RuleDefinition conforming to the contract
 */
export function adaptSecurityRuleToDefinition(rule: SecurityRule): RuleDefinition {
  return {
    // Core identification - directly copied from SecurityRule
    id: rule.id,
    name: rule.name,
    description: rule.description,
    category: rule.category,
    severity: rule.severity,
    fixSuggestion: rule.fixSuggestion,

    // Versioning - use current contract version for all static rules
    // During Phase 3 dynamic integration, rules can opt into specific versions
    version: CURRENT_CONTRACT_VERSION,
    compatibility: createMinimumVersionConstraint(CURRENT_CONTRACT_VERSION),

    // Execution hints - copy from SecurityRule if present
    requiresAnyTerms: rule.requiresAnyTerms,

    // Capabilities - all static engine rules are static-only (for now)
    // Dynamic rules will set supportsDynamic: true in Phase 3
    supportsStatic: true,
    supportsDynamic: false,

    // Metadata for future use
    tags: ["builtin", "static"],
    references: [],
  };
}

/**
 * Batch converts multiple SecurityRules to RuleDefinitions.
 * Useful for plugin loading and validation.
 */
export function adaptSecurityRulesToDefinitions(rules: readonly SecurityRule[]): RuleDefinition[] {
  return rules.map((rule) => adaptSecurityRuleToDefinition(rule));
}

/**
 * Reverses the adaptation for compatibility.
 * Converts a RuleDefinition back to a SecurityRule-compatible object.
 * Note: This is primarily useful for testing and backward compatibility,
 * not for production use (RuleDefinition is the canonical form).
 */
export function adaptDefinitionToSecurityRule(definition: RuleDefinition): SecurityRule {
  return {
    id: definition.id,
    name: definition.name,
    description: definition.description,
    category: definition.category,
    severity: definition.severity,
    fixSuggestion: definition.fixSuggestion,
    requiresAnyTerms: definition.requiresAnyTerms,
    // Note: detect() method is not provided; requires external mapping
    detect: () => [],
  } as SecurityRule;
}
