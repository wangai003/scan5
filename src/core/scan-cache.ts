import { createHash } from "node:crypto";
import type { Finding } from "../rules/types";
import { generateFindingId } from "../rules/rule-engine";

type CachedFindingTemplate = Omit<Finding, "id" | "filePath"> & {
  ordinal: number;
};

export type ScanCacheOptions = {
  maxEntries?: number;
};

/**
 * Cache for static rule evaluation results keyed by content hash + rule-pack version.
 */
export class ScanCache {
  private readonly maxEntries: number;
  private readonly entries = new Map<string, CachedFindingTemplate[]>();

  constructor(options: ScanCacheOptions = {}) {
    this.maxEntries = Math.max(1, options.maxEntries ?? 10_000);
  }

  buildKey(content: string, rulePackVersion: string): string {
    const contentHash = createHash("sha256").update(content).digest("hex");
    return `${contentHash}:${rulePackVersion}`;
  }

  get(content: string, rulePackVersion: string, filePath: string): Finding[] | undefined {
    const key = this.buildKey(content, rulePackVersion);
    const cached = this.entries.get(key);
    if (!cached) {
      return undefined;
    }

    // LRU refresh.
    this.entries.delete(key);
    this.entries.set(key, cached);
    return materializeFindings(cached, filePath);
  }

  set(content: string, rulePackVersion: string, findings: readonly Finding[]): void {
    const key = this.buildKey(content, rulePackVersion);
    const templates = toTemplates(findings);
    this.entries.set(key, templates);

    while (this.entries.size > this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (!oldestKey) {
        break;
      }
      this.entries.delete(oldestKey);
    }
  }

  get size(): number {
    return this.entries.size;
  }
}

function toTemplates(findings: readonly Finding[]): CachedFindingTemplate[] {
  const perRuleCounter = new Map<string, number>();
  return findings.map((finding) => {
    const count = perRuleCounter.get(finding.ruleId) ?? 0;
    perRuleCounter.set(finding.ruleId, count + 1);
    const { id: _id, filePath: _filePath, ...rest } = finding;
    return {
      ...rest,
      ordinal: count,
    };
  });
}

function materializeFindings(
  templates: readonly CachedFindingTemplate[],
  filePath: string
): Finding[] {
  return templates.map((template) => ({
    id: generateFindingId(filePath, template.ruleId, template.line, template.column, template.ordinal),
    filePath,
    ruleId: template.ruleId,
    ruleName: template.ruleName,
    description: template.description,
    category: template.category,
    severity: template.severity,
    message: template.message,
    fixSuggestion: template.fixSuggestion,
    confidence: template.confidence,
    line: template.line,
    column: template.column,
    excerpt: template.excerpt,
    pluginId: template.pluginId,
  }));
}
