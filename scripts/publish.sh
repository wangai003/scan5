#!/usr/bin/env bash
# publish.sh — Release tagging and distribution artifact verification
#
# Usage:
#   ./scripts/publish.sh [--dry-run]
#
# What this script does:
#   1. Runs the full verification suite (all CI gates)
#   2. Packs the npm tarball (npm pack) and verifies dist/ completeness
#   3. Prints the npm publish command — operator must run it manually
#      after reviewing the tarball contents
#
# Prerequisites:
#   - npm run verify must pass
#   - git working tree must be clean (no uncommitted changes)
#   - npm account with publish rights (run `npm login` first)

set -euo pipefail

DRY_RUN=false
for arg in "$@"; do
  [[ "$arg" == "--dry-run" ]] && DRY_RUN=true
done

VERSION=$(node -p "require('./package.json').version")
echo ""
echo "════════════════════════════════════════"
echo "  ai-guard v${VERSION} Release Script"
echo "════════════════════════════════════════"
echo ""

# ── Step 1: Full verification ──────────────────────────────────────────────
echo "Step 1: Running full verification suite..."
bash scripts/verify.sh
echo ""

# ── Step 2: Pack and inspect tarball ──────────────────────────────────────
echo "Step 2: Packing npm tarball..."
TARBALL=$(npm pack --dry-run 2>&1 | grep "^ai-guard-" | tail -1 | tr -d ' ')
npm pack 2>&1 | tail -5
echo ""
echo "Tarball: ${TARBALL}"
echo ""

echo "Contents of tarball (expecting dist/ files):"
tar -tzf "${TARBALL}" | sort

echo ""
echo "Verifying dist/ is present in tarball..."
if tar -tzf "${TARBALL}" | grep -q "^package/dist/"; then
  echo "✔ dist/ directory is present in tarball"
else
  echo "✘ FAIL: dist/ directory missing from tarball!"
  rm -f "${TARBALL}"
  exit 1
fi

echo ""
echo "Verifying key entry points exist in tarball..."
REQUIRED_FILES=(
  "package/dist/cli.js"
  "package/dist/sdk/index.js"
  "package/dist/sdk/ai-guard-sdk.js"
  "package/dist/sdk/audit-sink.js"
)
MISSING=0
for f in "${REQUIRED_FILES[@]}"; do
  if tar -tzf "${TARBALL}" | grep -q "^${f}$"; then
    echo "  ✔ ${f}"
  else
    echo "  ✘ MISSING: ${f}"
    MISSING=$((MISSING + 1))
  fi
done

if [[ "${MISSING}" -gt 0 ]]; then
  echo ""
  echo "✘ FAIL: ${MISSING} required file(s) missing from tarball"
  rm -f "${TARBALL}"
  exit 1
fi

echo ""
echo "✔ Tarball is complete"
echo ""

# ── Step 3: Print instructions ────────────────────────────────────────────
if [[ "${DRY_RUN}" == "true" ]]; then
  echo "DRY RUN: Skipping publish and tag steps."
  echo "Cleaning up tarball..."
  rm -f "${TARBALL}"
  echo ""
  echo "════════════════════════════════════════"
  echo "  DRY RUN COMPLETE — no changes published"
  echo "════════════════════════════════════════"
  exit 0
fi

echo "Step 3: Publish to npm registry"
echo ""
echo "  Run the following commands to publish:"
echo ""
echo "    npm publish ${TARBALL} --access public"
echo "    git tag v${VERSION}"
echo "    git push origin v${VERSION}"
echo ""
echo "  Or to publish automatically:"
echo ""
echo "    npm publish --access public"
echo "    git tag v${VERSION} && git push origin v${VERSION}"
echo ""
echo "════════════════════════════════════════"
echo "  Release artifact ready: ${TARBALL}"
echo "  Operator must publish manually."
echo "════════════════════════════════════════"
