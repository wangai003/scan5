#!/usr/bin/env bash
# smoke-release.sh — validate packed artifact works as both CLI and SDK
#
# Usage:
#   bash scripts/smoke-release.sh [path/to/tarball.tgz]
#
# If tarball is omitted, this script creates one via `npm pack`.

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

TARBALL="${1:-}"
CREATED_TARBALL=false

if [[ -z "$TARBALL" ]]; then
  TARBALL="$(npm pack | tail -1 | tr -d ' ')"
  CREATED_TARBALL=true
fi

if [[ ! -f "$TARBALL" ]]; then
  echo "ERROR: tarball not found: $TARBALL"
  exit 1
fi

TEMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/ai-guard-smoke.XXXXXX")"
cleanup() {
  rm -rf "$TEMP_DIR"
  if [[ "$CREATED_TARBALL" == "true" ]]; then
    rm -f "$TARBALL"
  fi
}
trap cleanup EXIT

pushd "$TEMP_DIR" >/dev/null
npm init -y >/dev/null 2>&1
npm install "$ROOT_DIR/$TARBALL" >/dev/null 2>&1

# 1) CLI smoke: binary should execute and print help text.
CLI_HELP_OUTPUT="$(npx ai-guard --help 2>&1 || true)"
echo "$CLI_HELP_OUTPUT" | grep -qi "usage"

# 2) SDK smoke: module should import and instantiate.
cat > smoke-sdk.js <<'EOF'
const { AIGuardSDK, FileAuditSink } = require("ai-guard/dist/sdk");

const sdk = new AIGuardSDK({
  environment: "production",
  capturePayloads: false,
  auditSink: new FileAuditSink({ filePath: "./audit.ndjson" }),
  privacyControls: {
    accessControl: {
      enforceTenantIsolation: true,
      allowCrossTenantReadForAdmins: true,
      tenantRoles: { "tenant-a": "reader", "sec-admin": "admin" },
    },
  },
});

if (!sdk || typeof sdk.scanRequestResponse !== "function") {
  throw new Error("SDK smoke failed");
}
console.log("SDK smoke ok");
EOF

node smoke-sdk.js >/dev/null

popd >/dev/null

echo "Smoke release passed: CLI + SDK are usable from packaged artifact"
