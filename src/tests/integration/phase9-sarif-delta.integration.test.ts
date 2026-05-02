import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { runScanCommand } from "../../commands/scan";
import { AppError } from "../../errors";
import { silentLogger } from "../helpers/test-helpers";

const FIXTURES_ROOT = resolve("src/tests/fixtures");

test("Phase 9 Reporting - scan command writes JSON and SARIF outputs", async () => {
  const temp = await mkdtemp(join(tmpdir(), "ai-guard-phase9-report-"));
  const jsonPath = join(temp, "report.json");
  const sarifPath = join(temp, "report.sarif");

  await runScanCommand(join(FIXTURES_ROOT, "vulnerable"), silentLogger, {
    json: jsonPath,
    sarif: sarifPath,
  });

  const jsonRaw = await readFile(jsonPath, "utf8");
  const sarifRaw = await readFile(sarifPath, "utf8");

  const json = JSON.parse(jsonRaw) as { issues: unknown[] };
  const sarif = JSON.parse(sarifRaw) as {
    version: string;
    runs: Array<{ results: unknown[] }>;
  };

  assert.ok(Array.isArray(json.issues));
  assert.equal(sarif.version, "2.1.0");
  assert.ok(Array.isArray(sarif.runs));
  assert.ok((sarif.runs[0]?.results.length ?? 0) >= 1);
});

test("Phase 9 Delta - ci-delta fails only on new high/critical findings", async () => {
  const temp = await mkdtemp(join(tmpdir(), "ai-guard-phase9-delta-"));
  const baselinePath = join(temp, "baseline.json");

  // Build a baseline report with zero findings.
  const baseline = {
    generatedAt: new Date().toISOString(),
    targetPath: "baseline",
    totals: {
      totalIssues: 0,
      discoveredFiles: 1,
      scannedFiles: 1,
      skippedUnsupportedFiles: 0,
      skippedLargeFiles: 0,
      failedFiles: 0,
      bytesRead: 0,
      elapsedMs: 1,
    },
    severityBreakdown: {
      critical: 0,
      high: 0,
      medium: 0,
      low: 0,
    },
    issues: [],
    groups: [],
  };
  await writeFile(baselinePath, JSON.stringify(baseline, null, 2), "utf8");

  await assert.rejects(
    () =>
      runScanCommand(join(FIXTURES_ROOT, "vulnerable"), silentLogger, {
        baseline: baselinePath,
        ciDelta: true,
      }),
    (error: unknown) => {
      assert.ok(error instanceof AppError);
      if (error instanceof AppError) {
        assert.equal(error.code, "QUALITY_GATE_FAILED");
      }
      return true;
    }
  );
});
