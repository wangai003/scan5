import type { AuditLogEntry } from "./types";
import { PrivacyControls } from "./privacy-controls";
import { NoopAuditSink, type AuditSink } from "./audit-sink";

/**
 * In-process audit log sink for runtime policy decisions.
 */
export class AuditLogPipeline {
  private entries: AuditLogEntry[] = [];
  private readonly onAuditLog?: (entry: AuditLogEntry) => void | Promise<void>;
  private totalRetentionDeletes = 0;

  constructor(
    private readonly privacyControls: PrivacyControls,
    onAuditLog?: (entry: AuditLogEntry) => void | Promise<void>,
    private readonly sink: AuditSink = new NoopAuditSink()
  ) {
    this.onAuditLog = onAuditLog;
  }

  async record(entry: AuditLogEntry): Promise<void> {
    const sanitized = this.privacyControls.sanitizeAuditEntry(entry);
    this.entries.push(sanitized);
    this.applyRetention();
    // Forward to persistent sink (never throws — failures are swallowed inside sink).
    await this.sink.write(sanitized);
    if (!this.onAuditLog) {
      return;
    }
    try {
      await this.onAuditLog(sanitized);
    } catch {
      // Audit callback failures must never block runtime flow.
    }
  }

  getEntries(): readonly AuditLogEntry[] {
    this.applyRetention();
    return [...this.entries];
  }

  getEntriesForTenant(tenantId: string): readonly AuditLogEntry[] {
    this.applyRetention();
    return this.entries.filter((entry) => entry.tenantId === tenantId);
  }

  deleteEntriesForTenant(tenantId: string): number {
    const before = this.entries.length;
    this.entries = this.entries.filter((entry) => entry.tenantId !== tenantId);
    return before - this.entries.length;
  }

  getRetentionDeleteCount(): number {
    return this.totalRetentionDeletes;
  }

  reset(): void {
    this.entries = [];
    this.totalRetentionDeletes = 0;
  }

  private applyRetention(now: number = Date.now()): void {
    const retained = this.privacyControls.enforceRetention(this.entries, now);
    this.totalRetentionDeletes += Math.max(0, this.entries.length - retained.length);
    this.entries = retained;
  }
}
