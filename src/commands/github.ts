import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { AppError } from "../errors";
import type { Logger } from "../logging/logger";
import { runScanCommand } from "./scan";
import {
  exchangeGitHubDeviceCodeForToken,
  getGitHubViewer,
  listAccessibleGitHubRepos,
  requestGitHubDeviceCode,
  type GitHubRepoSummary,
} from "../integration/github/api";
import {
  clearStoredGitHubAuth,
  getGitHubAuthFilePath,
  readStoredGitHubAuth,
  writeStoredGitHubAuth,
} from "../integration/github/auth-store";

type AuthLoginOptions = {
  tokenEnv?: string;
};

type RepoListOptions = {
  limit?: string;
};

type ScanGitHubOptions = {
  repo?: string;
  ref?: string;
  subdir?: string;
  html?: string;
  json?: string;
  sarif?: string;
  baseline?: string;
  ciDelta?: boolean;
};

const GITHUB_OAUTH_CLIENT_ID = "Ov23liyOdZ5M8PpuGplF";

async function sleep(ms: number): Promise<void> {
  await new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

function resolveTokenFromEnvName(name: string): string | undefined {
  const trimmed = name.trim();
  if (!trimmed) {
    return undefined;
  }
  return process.env[trimmed];
}

async function resolveAuthenticatedToken(): Promise<{ token: string; source: string; login?: string }> {
  const stored = await readStoredGitHubAuth();
  if (stored?.token) {
    return {
      token: stored.token,
      source: `stored session (${getGitHubAuthFilePath()})`,
      login: stored.login,
    };
  }

  if (process.env.AI_GUARD_GITHUB_TOKEN) {
    return {
      token: process.env.AI_GUARD_GITHUB_TOKEN,
      source: "AI_GUARD_GITHUB_TOKEN",
    };
  }

  if (process.env.GITHUB_TOKEN) {
    return {
      token: process.env.GITHUB_TOKEN,
      source: "GITHUB_TOKEN",
    };
  }

  throw new AppError(
    "GITHUB_AUTH_REQUIRED",
    "GitHub authentication is required. Run `ai-guard auth login` first.",
    2
  );
}

function parseRepoSlug(value: string): { owner: string; repo: string } {
  const trimmed = value.trim().replace(/^https:\/\/github\.com\//, "").replace(/\.git$/, "");
  const [owner, repo] = trimmed.split("/");
  if (!owner || !repo || trimmed.split("/").length !== 2) {
    throw new AppError(
      "INVALID_GITHUB_URL",
      "Repository must be in owner/repo format or a GitHub repository URL.",
      2
    );
  }
  return { owner, repo };
}

function parseLimit(value: string | undefined): number {
  if (!value) {
    return 30;
  }
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 100) {
    throw new AppError("INVALID_CONFIG", "--limit must be an integer between 1 and 100", 2);
  }
  return parsed;
}

function formatRepoRow(repo: GitHubRepoSummary): string {
  const visibility = repo.isPrivate ? "private" : "public";
  return `${repo.fullName} (${visibility})`;
}

async function selectRepositoryInteractively(repos: GitHubRepoSummary[]): Promise<GitHubRepoSummary> {
  if (repos.length === 0) {
    throw new AppError("GITHUB_REPO_LIST_EMPTY", "No accessible repositories were returned for this user.", 2);
  }

  output.write("Select a repository to scan:\n");
  repos.forEach((repo, index) => {
    output.write(`  ${index + 1}. ${formatRepoRow(repo)}\n`);
  });

  const rl = createInterface({ input, output });
  try {
    const answer = await rl.question("Enter selection number: ");
    const selection = Number.parseInt(answer.trim(), 10);
    if (!Number.isFinite(selection) || selection < 1 || selection > repos.length) {
      throw new AppError("INVALID_CONFIG", "Invalid selection number.", 2);
    }
    return repos[selection - 1] as GitHubRepoSummary;
  } finally {
    rl.close();
  }
}

export async function runAuthLoginCommand(options: AuthLoginOptions): Promise<void> {
  if (options.tokenEnv) {
    const token = resolveTokenFromEnvName(options.tokenEnv);
    if (!token) {
      throw new AppError(
        "GITHUB_AUTH_REQUIRED",
        `No token found in environment variable ${options.tokenEnv}.`,
        2
      );
    }

    const viewer = await getGitHubViewer(token);
    await writeStoredGitHubAuth(viewer.login, token);
    output.write(`GitHub authentication saved for ${viewer.login} (from ${options.tokenEnv}).\n`);
    return;
  }

  const clientId = process.env.AI_GUARD_GITHUB_CLIENT_ID || GITHUB_OAUTH_CLIENT_ID;
  const deviceCode = await requestGitHubDeviceCode(clientId, "repo");

  output.write("Open this URL in your browser to authorize AI Guard:\n");
  output.write(`  ${deviceCode.verificationUri}\n`);
  output.write(`Enter this one-time code: ${deviceCode.userCode}\n`);
  output.write("Waiting for GitHub authorization...\n");

  let intervalMs = deviceCode.interval * 1000;
  const deadline = Date.now() + deviceCode.expiresIn * 1000;
  let token: string | undefined;

  while (Date.now() < deadline) {
    await sleep(intervalMs);
    const status = await exchangeGitHubDeviceCodeForToken(clientId, deviceCode.deviceCode);

    if (status.status === "success" && status.accessToken) {
      token = status.accessToken;
      break;
    }

    if (status.status === "slow_down") {
      intervalMs += 5000;
    }
  }

  if (!token) {
    throw new AppError("GITHUB_AUTH_FAILED", "GitHub authorization timed out. Run `ai-guard auth login` again.", 2);
  }

  const viewer = await getGitHubViewer(token);
  await writeStoredGitHubAuth(viewer.login, token);
  output.write(`GitHub authentication saved for ${viewer.login}.\n`);
}

export async function runAuthStatusCommand(): Promise<void> {
  const stored = await readStoredGitHubAuth();
  if (!stored) {
    output.write("No stored GitHub authentication session found.\n");
    return;
  }
  output.write(`Logged in as ${stored.login}. Session file: ${getGitHubAuthFilePath()}\n`);
}

export async function runAuthLogoutCommand(): Promise<void> {
  await clearStoredGitHubAuth();
  output.write("Stored GitHub authentication session cleared.\n");
}

export async function runRepoListCommand(options: RepoListOptions): Promise<void> {
  const limit = parseLimit(options.limit);
  const { token } = await resolveAuthenticatedToken();
  const repos = await listAccessibleGitHubRepos(token, limit);

  if (repos.length === 0) {
    output.write("No accessible GitHub repositories found.\n");
    return;
  }

  output.write(`Accessible repositories (showing ${repos.length}):\n`);
  repos.forEach((repo, index) => {
    output.write(`  ${index + 1}. ${formatRepoRow(repo)}\n`);
  });
}

export async function runScanGitHubCommand(logger: Logger, options: ScanGitHubOptions = {}): Promise<void> {
  const { token } = await resolveAuthenticatedToken();

  let owner: string;
  let repo: string;

  if (options.repo) {
    const parsed = parseRepoSlug(options.repo);
    owner = parsed.owner;
    repo = parsed.repo;
  } else {
    const repos = await listAccessibleGitHubRepos(token, 30);
    const selected = await selectRepositoryInteractively(repos);
    owner = selected.owner;
    repo = selected.name;
  }

  const targetUrl = `https://github.com/${owner}/${repo}`;

  await runScanCommand(targetUrl, logger, {
    html: options.html,
    json: options.json,
    sarif: options.sarif,
    baseline: options.baseline,
    ciDelta: options.ciDelta,
    ref: options.ref,
    subdir: options.subdir,
    githubToken: token,
  });
}
