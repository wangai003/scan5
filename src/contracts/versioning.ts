/**
 * Version management for the scanning engine.
 * Handles versioning of rules, contracts, and engine compatibility.
 */

import type { VersionMetadata, CompatibilityConstraint } from "./types";
import { compareVersions, satisfiesConstraint } from "./validators";

/**
 * The current contract version that the scanning engine conforms to.
 * This should be bumped when the contract interfaces change.
 */
export const CURRENT_CONTRACT_VERSION: VersionMetadata = {
  major: 1,
  minor: 0,
  patch: 0,
  releaseDate: "2026-05-01",
};

/**
 * Version information for the current implementation.
 */
export const IMPLEMENTATION_VERSION: VersionMetadata = {
  major: 0,
  minor: 1,
  patch: 0,
  releaseDate: "2026-05-01",
};

/**
 * Checks if the current engine version can run a rule.
 */
export function isRuleCompatible(constraint: CompatibilityConstraint): boolean {
  return satisfiesConstraint(CURRENT_CONTRACT_VERSION, constraint);
}

/**
 * Checks if two versions are compatible (differ only in patch/minor, not major).
 */
export function areVersionsCompatible(v1: VersionMetadata, v2: VersionMetadata): boolean {
  // Breaking changes occur at major version boundaries
  return v1.major === v2.major;
}

/**
 * Formats a version as a string (e.g., "1.2.3").
 */
export function formatVersion(version: VersionMetadata): string {
  return `${version.major}.${version.minor}.${version.patch}`;
}

/**
 * Parses a version string (e.g., "1.2.3") into VersionMetadata.
 * Returns null if the string is invalid.
 */
export function parseVersion(versionString: string): VersionMetadata | null {
  const trimmed = versionString.trim();
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(trimmed);

  if (!match) {
    return null;
  }

  return {
    major: parseInt(match[1] ?? "0", 10),
    minor: parseInt(match[2] ?? "0", 10),
    patch: parseInt(match[3] ?? "0", 10),
  };
}

/**
 * Builds a compatibility constraint for a minimum version.
 */
export function createMinimumVersionConstraint(
  minVersion: VersionMetadata
): CompatibilityConstraint {
  return {
    minEngineVersion: minVersion,
    deprecated: false,
  };
}

/**
 * Builds a compatibility constraint for a version range.
 */
export function createVersionRangeConstraint(
  minVersion: VersionMetadata,
  maxVersion: VersionMetadata
): CompatibilityConstraint {
  return {
    minEngineVersion: minVersion,
    maxEngineVersion: maxVersion,
    deprecated: compareVersions(maxVersion, CURRENT_CONTRACT_VERSION) < 0,
  };
}

/**
 * Describes compatibility status with details.
 */
export type CompatibilityStatus = {
  compatible: boolean;
  reason: string;
  deprecatedSince?: VersionMetadata;
};

/**
 * Checks rule compatibility with detailed status.
 */
export function checkRuleCompatibility(
  constraint: CompatibilityConstraint
): CompatibilityStatus {
  if (constraint.deprecated) {
    return {
      compatible: false,
      reason: constraint.deprecationNotes ?? "Rule is deprecated",
      deprecatedSince: constraint.minEngineVersion,
    };
  }

  const minDiff = compareVersions(CURRENT_CONTRACT_VERSION, constraint.minEngineVersion);
  if (minDiff < 0) {
    return {
      compatible: false,
      reason: `Engine version ${formatVersion(CURRENT_CONTRACT_VERSION)} is below minimum required ${formatVersion(constraint.minEngineVersion)}`,
    };
  }

  if (constraint.maxEngineVersion) {
    const maxDiff = compareVersions(CURRENT_CONTRACT_VERSION, constraint.maxEngineVersion);
    if (maxDiff > 0) {
      return {
        compatible: false,
        reason: `Engine version ${formatVersion(CURRENT_CONTRACT_VERSION)} exceeds maximum supported ${formatVersion(constraint.maxEngineVersion)}`,
      };
    }
  }

  return {
    compatible: true,
    reason: "Rule is compatible with current engine",
  };
}
