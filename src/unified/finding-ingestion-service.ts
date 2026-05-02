import type { Finding } from "../rules/types";
import type { DynamicFinding } from "../sdk/types";
import type {
  CorrelationView,
  TriageFeedbackEntry,
  TriageFeedbackOutcome,
  IngestionResult,
  TriageQuery,
  TriageView,
  UnifiedFindingInput,
  UnifiedFindingRecord,
  UnifiedSeverity,
} from "../contracts/unified-findings";
import { buildFingerprintMaterial, buildStableFindingId } from "./fingerprinting";
import { CorrelationEngine } from "./correlation-engine";

type IngestionContext = {
  runId?: string;
};

type ApplyFeedbackInput = {
  findingId: string;
  outcome: TriageFeedbackOutcome;
  actor: string;
  note?: string;
  timestamp?: number;
};

const severityRank: Record<UnifiedSeverity, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

/**
 * Unifies static and dynamic findings for triage and prioritization.
 */
export class FindingIngestionService {
  private readonly byFingerprint = new Map<string, UnifiedFindingRecord>();
  private readonly correlationEngine = new CorrelationEngine();
  private totalObservations = 0;

  ingestStaticFindings(findings: readonly Finding[], context: IngestionContext = {}): IngestionResult {
    const inputs = findings.map((finding) => toUnifiedFromStatic(finding, context));
    return this.ingest(inputs);
  }

  ingestDynamicFindings(
    findings: readonly DynamicFinding[],
    context: IngestionContext = {}
  ): IngestionResult {
    const inputs = findings.map((finding) => toUnifiedFromDynamic(finding, context));
    return this.ingest(inputs);
  }

  ingest(inputs: readonly UnifiedFindingInput[]): IngestionResult {
    let uniqueAdded = 0;
    let deduped = 0;

    for (const input of inputs) {
      this.totalObservations += 1;
      const fingerprint = buildFingerprintMaterial(input);
      const existing = this.byFingerprint.get(fingerprint);
      if (existing) {
        deduped += 1;
        existing.occurrenceCount += 1;
        existing.lastSeenAt = Math.max(existing.lastSeenAt, input.timestamp);
        existing.confidenceMax = Math.max(existing.confidenceMax, input.confidence);
        if (severityRank[input.severity] > severityRank[existing.severityBase]) {
          existing.severityBase = input.severity;
        }
        existing.observations.push({
          plane: input.plane,
          sourceFindingId: input.sourceFindingId,
          severity: input.severity,
          confidence: input.confidence,
          message: input.message,
          timestamp: input.timestamp,
        });
        continue;
      }

      uniqueAdded += 1;
      const record: UnifiedFindingRecord = {
        id: buildStableFindingId(fingerprint),
        fingerprint,
        dedupeKey: fingerprint,
        ruleId: input.ruleId,
        ruleFamily: input.ruleFamily,
        category: input.category,
        servicePath: input.servicePath,
        locationKey: input.locationKey,
        severityBase: input.severity,
        severityFinal: input.severity,
        severityPromoted: false,
        confidenceMax: input.confidence,
        confidenceAdjusted: input.confidence,
        firstSeenAt: input.timestamp,
        lastSeenAt: input.timestamp,
        occurrenceCount: 1,
        feedbackSummary: {
          truePositiveCount: 0,
          falsePositiveCount: 0,
          acceptableRiskCount: 0,
        },
        feedbackHistory: [],
        observations: [
          {
            plane: input.plane,
            sourceFindingId: input.sourceFindingId,
            severity: input.severity,
            confidence: input.confidence,
            message: input.message,
            timestamp: input.timestamp,
          },
        ],
        correlation: {
          correlated: false,
          matchedPlanes: [input.plane],
          reasons: [],
          relatedFindingIds: [],
        },
      };

      this.byFingerprint.set(fingerprint, record);
    }

    this.refreshCorrelation();

    return {
      ingested: inputs.length,
      uniqueAdded,
      deduped,
      totalUnique: this.byFingerprint.size,
    };
  }

  applyFeedback(input: ApplyFeedbackInput): TriageFeedbackEntry {
    const finding = this.getAllRecords().find((record) => record.id === input.findingId);
    if (!finding) {
      throw new Error(`Unknown finding id: ${input.findingId}`);
    }

    const entry: TriageFeedbackEntry = {
      id: `fb:${input.findingId}:${Date.now()}:${finding.feedbackHistory.length + 1}`,
      timestamp: input.timestamp ?? Date.now(),
      findingId: input.findingId,
      outcome: input.outcome,
      actor: input.actor,
      note: input.note,
    };

    finding.feedbackHistory.push(entry);
    if (input.outcome === "true-positive") {
      finding.feedbackSummary.truePositiveCount += 1;
    } else if (input.outcome === "false-positive") {
      finding.feedbackSummary.falsePositiveCount += 1;
    } else {
      finding.feedbackSummary.acceptableRiskCount += 1;
    }
    finding.feedbackSummary.lastUpdatedAt = entry.timestamp;
    finding.confidenceAdjusted = recalibrateConfidence(finding);
    return entry;
  }

  queryFindings(query: TriageQuery = {}): UnifiedFindingRecord[] {
    const records = this.getAllRecords();
    return records
      .filter((record) => matchesQuery(record, query))
      .sort(compareForTriage);
  }

  getCorrelations(): CorrelationView[] {
    const groups = new Map<string, CorrelationView>();

    for (const record of this.getAllRecords()) {
      if (!record.correlation.correlated) {
        continue;
      }

      const ids = [record.id, ...record.correlation.relatedFindingIds].sort();
      const key = ids.join("|");

      if (groups.has(key)) {
        continue;
      }

      groups.set(key, {
        id: `corr:${key}`,
        servicePath: record.servicePath,
        ruleFamily: record.ruleFamily,
        planes: record.correlation.matchedPlanes,
        reasons: record.correlation.reasons,
        findingIds: ids,
      });
    }

    return Array.from(groups.values()).sort((left, right) => left.id.localeCompare(right.id));
  }

  getTriageView(query: TriageQuery = {}): TriageView {
    const findings = this.queryFindings(query);
    const correlations = this.getCorrelations().filter((correlation) =>
      correlation.findingIds.some((id) => findings.some((finding) => finding.id === id))
    );

    const unique = this.byFingerprint.size;
    const duplicates = Math.max(0, this.totalObservations - unique);

    return {
      summary: {
        totalUniqueFindings: unique,
        totalObservations: this.totalObservations,
        dedupeReduction: {
          removedDuplicates: duplicates,
          reductionPercent:
            this.totalObservations === 0
              ? 0
              : Number(((duplicates / this.totalObservations) * 100).toFixed(2)),
        },
        crossPlaneCorrelatedCount: this.getAllRecords().filter((record) => record.correlation.correlated).length,
        severityPromotedCount: this.getAllRecords().filter((record) => record.severityPromoted).length,
      },
      findings,
      correlations,
    };
  }

  reset(): void {
    this.byFingerprint.clear();
    this.totalObservations = 0;
  }

  private refreshCorrelation(): void {
    this.correlationEngine.correlate(this.getAllRecords());
  }

  private getAllRecords(): UnifiedFindingRecord[] {
    return Array.from(this.byFingerprint.values());
  }
}

function toUnifiedFromStatic(finding: Finding, _context: IngestionContext): UnifiedFindingInput {
  return {
    plane: "static",
    sourceFindingId: finding.id,
    ruleId: finding.ruleId,
    ruleFamily: findRuleFamily(finding.ruleId, finding.category),
    category: finding.category,
    severity: finding.severity,
    confidence: finding.confidence,
    message: finding.message,
    servicePath: normalizeServicePath(finding.filePath),
    locationKey: `${normalizeServicePath(finding.filePath)}:${finding.line}`,
    timestamp: Date.now(),
    raw: finding,
  };
}

function toUnifiedFromDynamic(
  finding: DynamicFinding,
  _context: IngestionContext
): UnifiedFindingInput {
  const servicePath = normalizeServicePath(finding.requestUrl);
  return {
    plane: "dynamic",
    sourceFindingId: finding.id,
    ruleId: finding.ruleId,
    ruleFamily: findRuleFamily(finding.ruleId, finding.category),
    category: finding.category,
    severity: finding.severity,
    confidence: finding.confidence,
    message: finding.message,
    servicePath,
    locationKey: servicePath,
    timestamp: finding.timestamp,
    raw: finding,
  };
}

function findRuleFamily(ruleId: string, fallbackCategory?: string): string {
  const normalized = ruleId.replace(/^dynamic-/, "");
  const parts = normalized.split("-");
  if (parts.length >= 2) {
    return `${parts[0]}-${parts[1]}`;
  }
  return fallbackCategory ?? normalized;
}

function normalizeServicePath(pathOrUrl: string): string {
  if (pathOrUrl.includes("://")) {
    try {
      return new URL(pathOrUrl).pathname || "/";
    } catch {
      return pathOrUrl;
    }
  }

  const unixPath = pathOrUrl.replace(/\\/g, "/");
  const withoutDot = unixPath.startsWith("./") ? unixPath.slice(1) : unixPath;
  return withoutDot.startsWith("/") ? withoutDot : `/${withoutDot}`;
}

function matchesQuery(record: UnifiedFindingRecord, query: TriageQuery): boolean {
  if (query.plane) {
    const hasPlane = record.observations.some((observation) => observation.plane === query.plane);
    if (!hasPlane) {
      return false;
    }
  }

  if (query.minSeverity && severityRank[record.severityFinal] < severityRank[query.minSeverity]) {
    return false;
  }

  if (query.correlatedOnly && !record.correlation.correlated) {
    return false;
  }

  if (query.promotedOnly && !record.severityPromoted) {
    return false;
  }

  if (query.servicePathPrefix && !record.servicePath.startsWith(query.servicePathPrefix)) {
    return false;
  }

  if (query.lowConfidenceOnly && record.confidenceAdjusted > 0.4) {
    return false;
  }

  if (query.disputedOnly && record.feedbackSummary.falsePositiveCount === 0) {
    return false;
  }

  if (
    query.highConfidenceConfirmedOnly &&
    !(record.confidenceAdjusted >= 0.8 && record.feedbackSummary.truePositiveCount > 0)
  ) {
    return false;
  }

  return true;
}

function recalibrateConfidence(record: UnifiedFindingRecord): number {
  const base = record.confidenceMax;
  const positiveBoost = Math.min(0.25, record.feedbackSummary.truePositiveCount * 0.05);
  const acceptablePenalty = Math.min(0.15, record.feedbackSummary.acceptableRiskCount * 0.03);
  const falsePositivePenalty = Math.min(0.45, record.feedbackSummary.falsePositiveCount * 0.09);
  const recalibrated = base + positiveBoost - acceptablePenalty - falsePositivePenalty;
  return Math.min(0.99, Math.max(0.05, Number(recalibrated.toFixed(3))));
}

function compareForTriage(left: UnifiedFindingRecord, right: UnifiedFindingRecord): number {
  const severityDiff = severityRank[right.severityFinal] - severityRank[left.severityFinal];
  if (severityDiff !== 0) {
    return severityDiff;
  }
  if (left.ruleFamily !== right.ruleFamily) {
    return left.ruleFamily.localeCompare(right.ruleFamily);
  }
  if (left.servicePath !== right.servicePath) {
    return left.servicePath.localeCompare(right.servicePath);
  }
  return left.id.localeCompare(right.id);
}
