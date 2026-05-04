import { access } from "node:fs/promises";
import { basename, join, relative, resolve } from "node:path";
import { AppError } from "../errors";
import type { Finding } from "../rules/types";
import type { Logger } from "../logging/logger";
import { cloneGitHubRepository } from "./github/cloner";
import { parseGitHubRepoUrl, withGitHubOverrides } from "./github/repo-parser";

export type ScanTargetOptions = {
  ref?: string;
  subdir?: string;
  githubTokenEnv?: string;
  githubToken?: string;
};

export type ResolvedScanTarget = {
  scanPath: string;
  displayTarget: string;
  cleanup(): Promise<void>;
};

async function resolveSubdir(rootPath: string, subdir: string): Promise<string> {
  const normalizedSubdir = subdir.replace(/^\/+|\/+$/g, "");
  if (!normalizedSubdir) {
    return rootPath;
  }
  if (normalizedSubdir.split("/").some((segment) => !segment || segment === "." || segment === "..")) {
    throw new AppError("INVALID_SUBDIR", "Subdirectory contains unsupported path segments", 2);
  }

  const candidate = join(rootPath, normalizedSubdir);
  const absoluteRoot = resolve(rootPath);
  const absoluteCandidate = resolve(candidate);
  const prefix = `${absoluteRoot}${absoluteRoot.endsWith("/") ? "" : "/"}`;
  if (absoluteCandidate !== absoluteRoot && !absoluteCandidate.startsWith(prefix)) {
    throw new AppError("INVALID_SUBDIR", "Subdirectory escapes scan root", 2);
  }

  try {
    await access(absoluteCandidate);
  } catch {
    throw new AppError("INVALID_SUBDIR", `Subdirectory not found: ${normalizedSubdir}`, 2);
  }

  return absoluteCandidate;
}

function noopCleanup(): Promise<void> {
  return Promise.resolve();
}

export async function resolveScanTarget(
  input: string,
  logger: Logger,
  options: ScanTargetOptions = {}
): Promise<ResolvedScanTarget> {
  const githubTarget = parseGitHubRepoUrl(input);
  if (!githubTarget) {
    const localPath = resolve(input);
    const scanPath = options.subdir ? await resolveSubdir(localPath, options.subdir) : localPath;
    return {
      scanPath,
      displayTarget: scanPath,
      cleanup: noopCleanup,
    };
  }

  const target = withGitHubOverrides(githubTarget, options);
  const cloned = await cloneGitHubRepository(target, logger, {
    githubTokenEnv: options.githubTokenEnv,
    githubToken: options.githubToken,
  });
  const scanPath = target.subdir ? await resolveSubdir(cloned.localPath, target.subdir) : cloned.localPath;
  return {
    scanPath,
    displayTarget: target.displayUrl,
    cleanup: cloned.cleanup,
  };
}

export function normalizeFindingPaths(
  findings: readonly Finding[],
  scanRoot: string
): Finding[] {
  return findings.map((finding) => {
    const relativePath = relative(scanRoot, finding.filePath);
    const normalizedPath = relativePath && !relativePath.startsWith("..") ? relativePath : basename(finding.filePath);
    return {
      ...finding,
      id: `${normalizedPath}:${finding.ruleId}:${finding.line}:${finding.column}`,
      filePath: normalizedPath,
    };
  });
}
