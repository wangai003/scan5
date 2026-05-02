import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { AppError } from "../../errors";
import type { Logger } from "../../logging/logger";
import { createTemporaryDirectory } from "../temp-dir";
import type { GitHubRepoTarget } from "./repo-parser";

export type ClonedRepository = {
  localPath: string;
  cleanup(): Promise<void>;
};

export type CloneGitHubRepositoryOptions = {
  githubTokenEnv?: string;
};

function validateTokenEnvName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new AppError("INVALID_GITHUB_TOKEN_ENV", "GitHub token environment variable name must not be empty", 2);
  }
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(trimmed)) {
    throw new AppError(
      "INVALID_GITHUB_TOKEN_ENV",
      "GitHub token environment variable name must contain only letters, numbers, and underscores, and must not start with a number",
      2
    );
  }
  return trimmed;
}

function resolveGitHubToken(githubTokenEnv: string | undefined): { token: string | undefined; source: string } {
  if (githubTokenEnv) {
    const envName = validateTokenEnvName(githubTokenEnv);
    return {
      token: process.env[envName],
      source: envName,
    };
  }

  return {
    token: process.env.AI_GUARD_GITHUB_TOKEN || process.env.GITHUB_TOKEN,
    source: "AI_GUARD_GITHUB_TOKEN or GITHUB_TOKEN",
  };
}

function githubAuthHeader(token: string): string {
  const value = Buffer.from(`x-access-token:${token}`, "utf8").toString("base64");
  return `AUTHORIZATION: basic ${value}`;
}

function buildCloneEnv(token: string | undefined): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    GIT_TERMINAL_PROMPT: "0",
    GIT_CONFIG_NOSYSTEM: "1",
  };

  if (token) {
    env.GIT_CONFIG_COUNT = "1";
    env.GIT_CONFIG_KEY_0 = "http.https://github.com/.extraheader";
    env.GIT_CONFIG_VALUE_0 = githubAuthHeader(token);
  }

  return env;
}

async function runGitClone(
  target: GitHubRepoTarget,
  destination: string,
  logger: Logger,
  token: string | undefined,
  tokenSource: string
): Promise<void> {
  logger.info(`Cloning GitHub repository ${target.displayUrl}`);

  async function runGit(args: string[]): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const child = spawn("git", args, {
        cwd: destination,
        env: buildCloneEnv(token),
        stdio: ["ignore", "ignore", "pipe"],
      });

      let stderr = "";
      child.stderr.on("data", (chunk: string | Buffer) => {
        stderr += typeof chunk === "string" ? chunk : chunk.toString("utf8");
      });

      child.on("error", (error) => {
        reject(
          new AppError(
            "GIT_CLONE_FAILED",
            `Failed to start git process (${error.message})`,
            1
          )
        );
      });

      child.on("close", (code) => {
        if (code === 0) {
          resolve();
          return;
        }

        const privateRepoHint = token
          ? ""
          : ` Set ${tokenSource} for private repositories.`;
        reject(
          new AppError(
            "GIT_CLONE_FAILED",
            `git command failed for ${target.displayUrl}${privateRepoHint}${stderr ? ` ${stderr.trim()}` : ""}`,
            1
          )
        );
      });
    });
  }

  await runGit(["init", "--initial-branch=ai-guard-temp"]);
  await runGit(["remote", "add", "origin", target.cloneUrl]);

  const fetchArgs = ["fetch", "--depth", "1", "--no-tags", "origin"];
  if (target.ref) {
    fetchArgs.push(target.ref);
  }

  await new Promise<void>((resolve, reject) => {
    const child = spawn("git", fetchArgs, {
      cwd: destination,
      env: buildCloneEnv(token),
      stdio: ["ignore", "ignore", "pipe"],
    });

    let stderr = "";
    child.stderr.on("data", (chunk: string | Buffer) => {
      stderr += typeof chunk === "string" ? chunk : chunk.toString("utf8");
    });

    child.on("error", (error) => {
      reject(
        new AppError(
          "GIT_CLONE_FAILED",
          `Failed to start git fetch process (${error.message})`,
          1
        )
      );
    });

    child.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      const privateRepoHint = token
        ? ""
        : ` Set ${tokenSource} for private repositories.`;
      reject(
        new AppError(
          "GIT_CLONE_FAILED",
          `git fetch failed for ${target.displayUrl}${privateRepoHint}${stderr ? ` ${stderr.trim()}` : ""}`,
          1
        )
      );
    });
  });

  await runGit(["checkout", "--detach", "FETCH_HEAD"]);
}

export async function cloneGitHubRepository(
  target: GitHubRepoTarget,
  logger: Logger,
  options: CloneGitHubRepositoryOptions = {}
): Promise<ClonedRepository> {
  const temporaryDirectory = await createTemporaryDirectory("ai-guard-github-");
  const repositoryPath = join(temporaryDirectory.path, "repo");
  await mkdir(repositoryPath, { recursive: true });

  const { token, source } = resolveGitHubToken(options.githubTokenEnv);

  try {
    await runGitClone(target, repositoryPath, logger, token, source);
  } catch (error) {
    await temporaryDirectory.cleanup();
    throw error;
  }

  return {
    localPath: repositoryPath,
    cleanup: temporaryDirectory.cleanup,
  };
}
