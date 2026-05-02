/**
 * Persistent audit sink implementations.
 *
 * An AuditSink is any object that durably records an AuditLogEntry outside
 * the current process.  The SDK calls `write()` after every policy decision;
 * failures are caught so they never block runtime traffic.
 *
 * Built-in implementations:
 *   - NoopAuditSink      — discards all entries (default / test)
 *   - FileAuditSink      — appends NDJSON lines to a local file
 *   - CompositeAuditSink — fans out to multiple sinks in parallel
 *
 * Custom sinks (database, cloud logging, SIEM, …) must implement AuditSink.
 */

import { appendFile } from "node:fs/promises";
import type { AuditLogEntry } from "./types";

// ---------------------------------------------------------------------------
// Interface
// ---------------------------------------------------------------------------

export interface AuditSink {
  /**
   * Durably write one audit log entry.
   * Implementations MUST be idempotent (entries may be replayed on retry).
   * Implementations MUST NOT throw; catch and handle all errors internally.
   */
  write(entry: AuditLogEntry): Promise<void>;

  /**
   * Optional: flush any buffered entries before process exit.
   * Called by AIGuardSDK.shutdown().
   */
  flush?(): Promise<void>;
}

// ---------------------------------------------------------------------------
// NoopAuditSink
// ---------------------------------------------------------------------------

/**
 * Discards all entries.  Used in development and tests when no persistence
 * is required.
 */
export class NoopAuditSink implements AuditSink {
  async write(_entry: AuditLogEntry): Promise<void> {
    // intentionally empty
  }
}

// ---------------------------------------------------------------------------
// FileAuditSink
// ---------------------------------------------------------------------------

export type FileAuditSinkOptions = {
  /** Absolute path to the NDJSON log file. */
  filePath: string;
  /**
   * If true, a failed write is retried once after a short delay.
   * Default: true
   */
  retryOnError?: boolean;
  /**
   * Callback invoked when a write permanently fails (after any retry).
   * Default: writes to stderr.
   */
  onError?: (error: unknown, entry: AuditLogEntry) => void;
};

/**
 * Appends one NDJSON line per audit entry to a local file.
 * Survives process restarts: entries are flushed to disk on every `write()`.
 *
 * Usage:
 *   const sdk = new AIGuardSDK({
 *     auditSink: new FileAuditSink({ filePath: "/var/log/ai-guard-audit.ndjson" }),
 *   });
 */
export class FileAuditSink implements AuditSink {
  private readonly filePath: string;
  private readonly retryOnError: boolean;
  private readonly onError: (error: unknown, entry: AuditLogEntry) => void;

  constructor(options: FileAuditSinkOptions) {
    this.filePath = options.filePath;
    this.retryOnError = options.retryOnError ?? true;
    this.onError =
      options.onError ??
      ((error, entry) => {
        process.stderr.write(
          `[ai-guard][audit-sink] Failed to write entry ${entry.id}: ${String(error)}\n`
        );
      });
  }

  async write(entry: AuditLogEntry): Promise<void> {
    const line = JSON.stringify(entry) + "\n";
    try {
      await appendFile(this.filePath, line, "utf8");
    } catch (firstError) {
      if (!this.retryOnError) {
        this.onError(firstError, entry);
        return;
      }
      // Retry once after a brief pause (e.g. transient lock contention).
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
      try {
        await appendFile(this.filePath, line, "utf8");
      } catch (secondError) {
        this.onError(secondError, entry);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// CompositeAuditSink
// ---------------------------------------------------------------------------

/**
 * Fans out writes to multiple sinks in parallel.
 * Failures in one sink do not prevent writes to others.
 *
 * Usage:
 *   const sdk = new AIGuardSDK({
 *     auditSink: new CompositeAuditSink([
 *       new FileAuditSink({ filePath: "/var/log/ai-guard-audit.ndjson" }),
 *       new MySiemSink(),
 *     ]),
 *   });
 */
export class CompositeAuditSink implements AuditSink {
  constructor(private readonly sinks: AuditSink[]) {}

  async write(entry: AuditLogEntry): Promise<void> {
    await Promise.allSettled(this.sinks.map((s) => s.write(entry)));
  }

  async flush(): Promise<void> {
    await Promise.allSettled(
      this.sinks.flatMap((s) => (s.flush ? [s.flush()] : []))
    );
  }
}
