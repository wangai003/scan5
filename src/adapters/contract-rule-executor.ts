/**
 * Contract-based rule executor that evaluates rules through the canonical contract layer.
 * This executor provides the same results as the legacy RuleEngine but with contract validation.
 */

import { createStaticContextAdapter } from "./static-context-adapter";
import { adaptSecurityRuleToDefinition } from "./rule-definition-adapter";
import {
  validateRuleDefinition,
  validateFinding,
} from "../contracts/validators";
import {
  checkRuleCompatibility,
  isRuleCompatible,
} from "../contracts/versioning";
import type { Finding } from "../rules/types";
import type { LoadedRule } from "../rules/loader";
import type { FindingSchema, StaticContext } from "../contracts/types";

/**
 * Configuration for the contract rule executor.
 */
export type ContractRuleExecutorOptions = {
  /**
   * Whether to validate rules against the contract on load.
   * Enables early error detection but adds minimal overhead.
   */
  validateOnLoad?: boolean;

  /**
   * Whether to validate findings against the FindingSchema contract.
   * Catches schema violations for observability.
   */
  validateFindings?: boolean;

  /**
   * Whether to enforce compatibility constraints.
   * If false, deprecated rules will still execute.
   */
  enforceCompatibility?: boolean;
};

/**
 * Finding ID generator - generates deterministic IDs for deduplication.
 */
function generateFindingId(
  filePath: string,
  ruleId: string,
  line: number,
  column: number,
  ordinal: number
): string {
  return `${filePath}:${ruleId}:${line}:${column}:${ordinal}`;
}

/**
 * Contract-based rule executor that evaluates rules through the contract layer.
 * This executor is a drop-in replacement for RuleEngine with contract validation.
 */
export class ContractRuleExecutor {
  private readonly loadedRules: readonly LoadedRule[];
  private readonly options: Required<ContractRuleExecutorOptions>;

  constructor(
    loadedRules: readonly LoadedRule[],
    options?: ContractRuleExecutorOptions
  ) {
    this.loadedRules = [...loadedRules].sort((a, b) =>
      a.rule.id.localeCompare(b.rule.id)
    );
    this.options = {
      validateOnLoad: options?.validateOnLoad ?? false,
      validateFindings: options?.validateFindings ?? false,
      enforceCompatibility: options?.enforceCompatibility ?? true,
    };

    if (this.options.validateOnLoad) {
      this.validateRules();
    }
  }

  /**
   * Validates all loaded rules against the RuleDefinition contract.
   * Throws an error if any rule fails validation.
   */
  private validateRules(): void {
    for (const loaded of this.loadedRules) {
      const definition = adaptSecurityRuleToDefinition(loaded.rule);
      const validation = validateRuleDefinition(definition);
      if (!validation.isValid) {
        throw new Error(
          `Rule ${loaded.rule.id} failed contract validation: ${validation.errors.join("; ")}`
        );
      }
    }
  }

  /**
   * Converts a RuleMatch + Finding data into a canonical FindingSchema.
   */
  private toFindingSchema(
    filePath: string,
    ruleId: string,
    finding: Finding,
    context: StaticContext
  ): FindingSchema {
    return {
      id: finding.id,
      ruleId: finding.ruleId,
      engineType: "static",
      filePath: finding.filePath,
      line: finding.line,
      column: finding.column,
      ruleName: finding.ruleName,
      description: finding.description,
      category: finding.category,
      severity: finding.severity,
      message: finding.message,
      excerpt: finding.excerpt,
      evidence: finding.excerpt,
      confidence: finding.confidence,
      fixSuggestion: finding.fixSuggestion,
      pluginId: finding.pluginId,
      timestamp: Date.now(),
      version: {
        major: 1,
        minor: 0,
        patch: 0,
      },
    };
  }

  /**
   * Evaluates all loaded rules against a file using the contract layer.
   * Returns findings in the same format as the legacy RuleEngine for compatibility.
   *
   * @param filePath Normalized file path for location tracking
   * @param content Complete file content
   * @returns Array of findings, deterministically ordered
   */
  evaluate(filePath: string, content: string): Finding[] {
    const context = createStaticContextAdapter(filePath, content);
    const lowerContent = content.toLowerCase();
    const findings: Finding[] = [];

    for (const loaded of this.loadedRules) {
      const definition = adaptSecurityRuleToDefinition(loaded.rule);

      // Check compatibility if enforcing
      if (this.options.enforceCompatibility && !isRuleCompatible(definition.compatibility)) {
        const status = checkRuleCompatibility(definition.compatibility);
        // Log or skip incompatible rules in production
        continue;
      }

      // Prefilter by required terms (same as legacy RuleEngine)
      if (definition.requiresAnyTerms && definition.requiresAnyTerms.length > 0) {
        const shouldRun = definition.requiresAnyTerms.some((term) =>
          lowerContent.includes(term)
        );
        if (!shouldRun) {
          continue;
        }
      }

      // Evaluate the rule using the legacy detect method
      // (rules are still SecurityRule with detect() methods)
      const matches = loaded.rule.detect(context as any);

      // Convert matches to findings
      for (let index = 0; index < matches.length; index += 1) {
        const match = matches[index];
        if (!match) {
          continue;
        }

        const lineInfo = context.getLineFromOffset(match.start);
        const excerpt = context.getWindow(match.start, match.end, 30).replace(/\n/g, "\\n");

        const finding: Finding = {
          id: generateFindingId(
            filePath,
            loaded.rule.id,
            lineInfo.line,
            lineInfo.column,
            index
          ),
          filePath,
          ruleId: loaded.rule.id,
          ruleName: loaded.rule.name,
          description: loaded.rule.description,
          category: loaded.rule.category,
          severity: loaded.rule.severity,
          message: match.message ?? loaded.rule.description,
          fixSuggestion: loaded.rule.fixSuggestion,
          confidence: match.confidence,
          line: lineInfo.line,
          column: lineInfo.column,
          excerpt,
          pluginId: loaded.pluginId,
        };

        // Optionally validate finding against contract
        if (this.options.validateFindings) {
          const schema = this.toFindingSchema(filePath, loaded.rule.id, finding, context);
          const validation = validateFinding(schema);
          if (!validation.isValid) {
            // Log warning but don't fail - findings are still valid for scanning purposes
            continue;
          }
        }

        findings.push(finding);
      }
    }

    // Sort findings deterministically (same ordering as legacy RuleEngine)
    findings.sort((a, b) => {
      if (a.filePath !== b.filePath) {
        return a.filePath.localeCompare(b.filePath);
      }
      if (a.line !== b.line) {
        return a.line - b.line;
      }
      if (a.column !== b.column) {
        return a.column - b.column;
      }
      return a.ruleId.localeCompare(b.ruleId);
    });

    return findings;
  }

  /**
   * Gets information about loaded rules for diagnostics.
   */
  getRuleInfo(): Array<{
    ruleId: string;
    name: string;
    compatible: boolean;
    reason?: string;
  }> {
    return this.loadedRules.map((loaded) => {
      const definition = adaptSecurityRuleToDefinition(loaded.rule);
      if (!this.options.enforceCompatibility) {
        return { ruleId: loaded.rule.id, name: loaded.rule.name, compatible: true };
      }

      const compatible = isRuleCompatible(definition.compatibility);
      if (compatible) {
        return { ruleId: loaded.rule.id, name: loaded.rule.name, compatible: true };
      }

      const status = checkRuleCompatibility(definition.compatibility);
      return {
        ruleId: loaded.rule.id,
        name: loaded.rule.name,
        compatible: false,
        reason: status.reason,
      };
    });
  }
}
