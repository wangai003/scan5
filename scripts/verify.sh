#!/usr/bin/env bash
# verify.sh — One-command production readiness verification
# Usage: ./scripts/verify.sh [--skip-benchmark]
#
# Exit codes:
#   0 = all gates passed (GO)
#   1 = one or more gates failed (NO-GO)

set -euo pipefail

SKIP_BENCHMARK=false
for arg in "$@"; do
  [[ "$arg" == "--skip-benchmark" ]] && SKIP_BENCHMARK=true
done

PASS=0
FAIL=0
RESULTS=()

run_gate() {
  local name="$1"
  shift
  echo ""
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
  echo "GATE: $name"
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
  if "$@" ; then
    echo "✔ PASS: $name"
    PASS=$((PASS + 1))
    RESULTS+=("PASS  $name")
  else
    echo "✘ FAIL: $name"
    FAIL=$((FAIL + 1))
    RESULTS+=("FAIL  $name")
  fi
}

# ── 0. Build ──────────────────────────────────────────────────────────────
run_gate "TypeScript Build" npm run build

# ── 1. Unit tests ─────────────────────────────────────────────────────────
unit_gate() {
  local out
  out=$(node --test "dist/tests/unit/**/*.test.js" 2>&1)
  echo "$out"
  local fails
  fails=$(echo "$out" | grep -E "^ℹ fail" | awk '{print $3}')
  [[ "$fails" == "0" ]]
}
run_gate "Unit Tests" unit_gate

# ── 2. Contract tests ──────────────────────────────────────────────────────
contract_gate() {
  local out
  out=$(node --test \
    "dist/tests/unit/contracts.test.js" \
    "dist/tests/integration/phase1-contracts.integration.test.js" 2>&1)
  echo "$out"
  local fails
  fails=$(echo "$out" | grep -E "^ℹ fail" | awk '{print $3}')
  [[ "$fails" == "0" ]]
}
run_gate "Contract Tests" contract_gate

# ── 3. Integration tests ───────────────────────────────────────────────────
integration_gate() {
  local out
  out=$(node --test "dist/tests/integration/**/*.test.js" 2>&1)
  echo "$out"
  local fails
  fails=$(echo "$out" | grep -E "^ℹ fail" | awk '{print $3}')
  [[ "$fails" == "0" ]]
}
run_gate "Integration Tests" integration_gate

# ── 4. Quality gates (FP rate + latency) ──────────────────────────────────
quality_gate() {
  local out
  out=$(node --test "dist/tests/unit/phase8-quality-gates.test.js" 2>&1)
  echo "$out"
  local fails
  fails=$(echo "$out" | grep -E "^ℹ fail" | awk '{print $3}')
  [[ "$fails" == "0" ]]
}
run_gate "Quality Gates (FP rate + latency)" quality_gate

# ── 5. Benchmark SLO gate (optional) ──────────────────────────────────────
if [[ "$SKIP_BENCHMARK" == "false" ]]; then
  benchmark_gate() {
    node dist/benchmarks/phase6-load-test.js
    node -e "
      const fs = require('fs');
      const r = JSON.parse(fs.readFileSync('docs/operations/phase6-load-test-results.json','utf8'));
      const SLO = { throughput: 50, p95Ms: 100, successRate: 0.99 };
      let ok = true;
      if (r.staticMetrics.throughputFilesPerSec < SLO.throughput) { console.error('FAIL throughput', r.staticMetrics.throughputFilesPerSec); ok = false; }
      if (r.staticMetrics.p95FileLatencyMs      > SLO.p95Ms)      { console.error('FAIL p95 latency', r.staticMetrics.p95FileLatencyMs); ok = false; }
      if (r.runtimeMetrics.successRate          < SLO.successRate) { console.error('FAIL success rate', r.runtimeMetrics.successRate); ok = false; }
      if (!ok) process.exit(1);
      console.log('SLO thresholds met: throughput=' + r.staticMetrics.throughputFilesPerSec +
        ' files/s, p95=' + r.staticMetrics.p95FileLatencyMs + 'ms, successRate=' + r.runtimeMetrics.successRate);
    "
  }
  run_gate "Benchmark SLO Gate" benchmark_gate
else
  echo ""
  echo "⚠ Benchmark gate skipped (--skip-benchmark)"
  RESULTS+=("SKIP  Benchmark SLO Gate")
fi

# ── Summary ────────────────────────────────────────────────────────────────
echo ""
echo "════════════════════════════════════════"
echo "  VERIFICATION SUMMARY"
echo "════════════════════════════════════════"
for line in "${RESULTS[@]}"; do
  echo "  $line"
done
echo ""
echo "  Passed: $PASS  Failed: $FAIL"
echo ""

if [[ "$FAIL" -eq 0 ]]; then
  echo "  DECISION: ✔ GO — all gates passed"
  echo "════════════════════════════════════════"
  exit 0
else
  echo "  DECISION: ✘ NO-GO — $FAIL gate(s) failed"
  echo "════════════════════════════════════════"
  exit 1
fi
