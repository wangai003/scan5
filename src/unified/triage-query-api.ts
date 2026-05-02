import type {
  TriageFeedbackEntry,
  TriageFeedbackOutcome,
  TriageQuery,
  TriageView,
  UnifiedFindingRecord,
} from "../contracts/unified-findings";
import { FindingIngestionService } from "./finding-ingestion-service";

/**
 * Query facade for triage workflows.
 */
export class TriageQueryApi {
  constructor(private readonly store: FindingIngestionService) {}

  list(query: TriageQuery = {}): UnifiedFindingRecord[] {
    return this.store.queryFindings(query);
  }

  correlated(query: TriageQuery = {}): UnifiedFindingRecord[] {
    return this.store.queryFindings({ ...query, correlatedOnly: true });
  }

  promoted(query: TriageQuery = {}): UnifiedFindingRecord[] {
    return this.store.queryFindings({ ...query, promotedOnly: true });
  }

  lowConfidence(query: TriageQuery = {}): UnifiedFindingRecord[] {
    return this.store.queryFindings({ ...query, lowConfidenceOnly: true });
  }

  disputed(query: TriageQuery = {}): UnifiedFindingRecord[] {
    return this.store.queryFindings({ ...query, disputedOnly: true });
  }

  confirmed(query: TriageQuery = {}): UnifiedFindingRecord[] {
    return this.store.queryFindings({ ...query, highConfidenceConfirmedOnly: true });
  }

  feedback(input: {
    findingId: string;
    outcome: TriageFeedbackOutcome;
    actor: string;
    note?: string;
    timestamp?: number;
  }): TriageFeedbackEntry {
    return this.store.applyFeedback(input);
  }

  triageView(query: TriageQuery = {}): TriageView {
    return this.store.getTriageView(query);
  }
}
