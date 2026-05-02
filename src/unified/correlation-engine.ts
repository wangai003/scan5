import type {
  CorrelationReason,
  CorrelationSummary,
  UnifiedFindingRecord,
  UnifiedSeverity,
} from "../contracts/unified-findings";

const severityRank: Record<UnifiedSeverity, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

export class CorrelationEngine {
  correlate(records: UnifiedFindingRecord[]): void {
    for (const record of records) {
      const related: UnifiedFindingRecord[] = [];
      for (const candidate of records) {
        if (candidate.id === record.id) {
          continue;
        }
        const reasons = this.reasons(record, candidate);
        if (reasons.length === 0) {
          continue;
        }
        const crossPlane = hasCrossPlane([record, candidate]);
        if (!crossPlane) {
          continue;
        }
        related.push(candidate);
      }

      record.correlation = this.buildCorrelationSummary(record, related);
      record.severityFinal = promoteSeverity(record.severityBase, record.correlation.correlated);
      record.severityPromoted = record.severityFinal !== record.severityBase;
    }
  }

  private reasons(a: UnifiedFindingRecord, b: UnifiedFindingRecord): CorrelationReason[] {
    const reasons: CorrelationReason[] = [];

    if (a.ruleFamily === b.ruleFamily) {
      reasons.push("rule-family");
    }

    if (a.servicePath === b.servicePath) {
      reasons.push("service-path");
    }

    if (a.locationKey && b.locationKey && a.locationKey === b.locationKey) {
      reasons.push("location");
    }

    // Require strong overlap to avoid noisy correlations.
    if (reasons.length < 2) {
      return [];
    }

    return reasons;
  }

  private buildCorrelationSummary(
    source: UnifiedFindingRecord,
    related: UnifiedFindingRecord[]
  ): CorrelationSummary {
    if (related.length === 0) {
      return {
        correlated: false,
        matchedPlanes: uniquePlanes(source),
        reasons: [],
        relatedFindingIds: [],
      };
    }

    const reasonSet = new Set<CorrelationReason>();
    const matchedPlanes = new Set(source.observations.map((observation) => observation.plane));
    const relatedFindingIds = new Set<string>();

    for (const candidate of related) {
      relatedFindingIds.add(candidate.id);
      for (const observation of candidate.observations) {
        matchedPlanes.add(observation.plane);
      }
      for (const reason of this.reasons(source, candidate)) {
        reasonSet.add(reason);
      }
    }

    return {
      correlated: true,
      matchedPlanes: Array.from(matchedPlanes).sort(),
      reasons: Array.from(reasonSet).sort(),
      relatedFindingIds: Array.from(relatedFindingIds).sort(),
    };
  }
}

function hasCrossPlane(records: UnifiedFindingRecord[]): boolean {
  const planes = new Set(records.flatMap((record) => record.observations.map((observation) => observation.plane)));
  return planes.has("static") && planes.has("dynamic");
}

function uniquePlanes(record: UnifiedFindingRecord): ("static" | "dynamic")[] {
  return Array.from(new Set(record.observations.map((observation) => observation.plane))).sort();
}

function promoteSeverity(base: UnifiedSeverity, crossPlaneConfirmed: boolean): UnifiedSeverity {
  if (!crossPlaneConfirmed) {
    return base;
  }

  const promotedRank = Math.min(4, severityRank[base] + 1);
  const entries = Object.entries(severityRank) as [UnifiedSeverity, number][];
  return entries.find((entry) => entry[1] === promotedRank)?.[0] ?? base;
}
