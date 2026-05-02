import type { UnifiedFindingInput } from "../contracts/unified-findings";

/**
 * Build stable fingerprint material from normalized, rescan-stable fields.
 */
export function buildFingerprintMaterial(input: UnifiedFindingInput): string {
  return [
    input.plane,
    input.ruleFamily,
    input.category,
    input.servicePath,
    input.locationKey ?? "",
    normalizeMessage(input.message),
  ].join("|");
}

export function hashStable(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function buildStableFindingId(fingerprint: string): string {
  return `uf:${hashStable(fingerprint)}`;
}

function normalizeMessage(message: string): string {
  return message.toLowerCase().replace(/\s+/g, " ").trim();
}
