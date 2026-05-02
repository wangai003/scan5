import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

async function load(path: string): Promise<string> {
  return readFile(resolve(path), "utf8");
}

test("phase 0 ADR includes control and data plane boundaries", async () => {
  const adr = await load("docs/architecture/ADR-0001-unified-static-dynamic-model.md");
  assert.match(adr, /Control Plane/i);
  assert.match(adr, /Data Plane/i);
  assert.match(adr, /Non-Goals/i);
});

test("phase 0 gap analysis includes required risk categories", async () => {
  const gap = await load("docs/planning/phase-0-gap-analysis.md");
  assert.match(gap, /Latency Risk/i);
  assert.match(gap, /Privacy Risk/i);
  assert.match(gap, /False-Positive Drift/i);
});

test("phase roadmap includes rollback points", async () => {
  const roadmap = await load("docs/planning/unified-static-dynamic-roadmap.md");
  assert.match(roadmap, /Rollback point/i);
  assert.match(roadmap, /Phase 1/i);
  assert.match(roadmap, /Phase 8/i);
});

test("phase 9 docs drift guard - SDK README reflects current runtime defaults", async () => {
  const sdkReadme = await load("SDK_README.md");
  assert.match(sdkReadme, /capturePayloads.*default:\s*false/i);
  assert.match(sdkReadme, /enforceTenantIsolation/i);
  assert.match(sdkReadme, /auditSink/i);
  assert.doesNotMatch(sdkReadme, /@ai-guard\/sdk/i);
});
