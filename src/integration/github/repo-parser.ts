import { AppError } from "../../errors";

export type GitHubRepoTarget = {
  owner: string;
  repo: string;
  ref?: string;
  subdir?: string;
  cloneUrl: string;
  displayUrl: string;
};

function cleanRepoName(value: string): string {
  return value.endsWith(".git") ? value.slice(0, -4) : value;
}

function validateSegment(label: string, value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new AppError("INVALID_GITHUB_URL", `GitHub ${label} is missing`, 2);
  }
  if (!/^[A-Za-z0-9._-]+$/.test(trimmed)) {
    throw new AppError("INVALID_GITHUB_URL", `GitHub ${label} contains unsupported characters`, 2);
  }
  return trimmed;
}

function validateRef(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new AppError("INVALID_GITHUB_URL", "GitHub ref is missing", 2);
  }
  if (!/^[A-Za-z0-9._\/-]+$/.test(trimmed) || trimmed.startsWith("/") || trimmed.endsWith("/") || trimmed.includes("..")) {
    throw new AppError("INVALID_GITHUB_URL", "GitHub ref contains unsupported characters", 2);
  }
  return trimmed;
}

function normalizeSubdir(value: string): string {
  const trimmed = value.trim().replace(/^\/+|\/+$/g, "");
  if (!trimmed) {
    throw new AppError("INVALID_GITHUB_URL", "GitHub subdirectory is missing", 2);
  }
  if (trimmed.split("/").some((segment) => !segment || segment === "." || segment === "..")) {
    throw new AppError("INVALID_GITHUB_URL", "GitHub subdirectory contains unsupported path segments", 2);
  }
  return trimmed;
}

function buildTarget(owner: string, repo: string, ref?: string, subdir?: string): GitHubRepoTarget {
  const safeOwner = validateSegment("owner", owner);
  const safeRepo = validateSegment("repository", cleanRepoName(repo));
  const safeRef = ref ? validateRef(ref) : undefined;
  const safeSubdir = subdir ? normalizeSubdir(subdir) : undefined;
  const treeSuffix = safeRef ? `/tree/${safeRef}${safeSubdir ? `/${safeSubdir}` : ""}` : "";

  return {
    owner: safeOwner,
    repo: safeRepo,
    ref: safeRef,
    subdir: safeSubdir,
    cloneUrl: `https://github.com/${safeOwner}/${safeRepo}.git`,
    displayUrl: `https://github.com/${safeOwner}/${safeRepo}${treeSuffix}`,
  };
}

function parseHttpsUrl(input: string): GitHubRepoTarget | null {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }

  if (url.protocol !== "https:" || url.hostname !== "github.com") {
    return null;
  }

  const segments = url.pathname.split("/").filter(Boolean);
  if (segments.length < 2) {
    throw new AppError("INVALID_GITHUB_URL", "GitHub URL must include owner and repository", 2);
  }

  if (segments.length === 2) {
    return buildTarget(segments[0] ?? "", segments[1] ?? "");
  }

  if (segments[2] === "tree" && segments.length >= 4) {
    const ref = segments[3] ?? "";
    const subdir = segments.length > 4 ? segments.slice(4).join("/") : undefined;
    return buildTarget(segments[0] ?? "", segments[1] ?? "", ref, subdir);
  }

  throw new AppError(
    "INVALID_GITHUB_URL",
    "Only repository URLs and repository tree URLs with an explicit branch are supported",
    2
  );
}

function parseSshUrl(input: string): GitHubRepoTarget | null {
  const match = /^git@github\.com:([^/]+)\/([^/]+?)(?:\.git)?$/.exec(input.trim());
  if (!match) {
    return null;
  }

  return buildTarget(match[1] ?? "", match[2] ?? "");
}

export function parseGitHubRepoUrl(input: string): GitHubRepoTarget | null {
  return parseHttpsUrl(input) ?? parseSshUrl(input);
}

export function withGitHubOverrides(
  target: GitHubRepoTarget,
  overrides: { ref?: string; subdir?: string }
): GitHubRepoTarget {
  return buildTarget(
    target.owner,
    target.repo,
    overrides.ref ?? target.ref,
    overrides.subdir ?? target.subdir
  );
}
