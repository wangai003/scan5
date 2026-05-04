import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

type StoredGitHubAuth = {
  login: string;
  token: string;
  savedAt: string;
};

const AUTH_FILE_PATH = join(homedir(), ".ai-guard", "github-auth.json");

export function getGitHubAuthFilePath(): string {
  return AUTH_FILE_PATH;
}

export async function readStoredGitHubAuth(): Promise<StoredGitHubAuth | null> {
  try {
    const raw = await readFile(AUTH_FILE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<StoredGitHubAuth>;
    if (!parsed || typeof parsed.login !== "string" || typeof parsed.token !== "string") {
      return null;
    }
    return {
      login: parsed.login,
      token: parsed.token,
      savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function writeStoredGitHubAuth(login: string, token: string): Promise<void> {
  await mkdir(dirname(AUTH_FILE_PATH), { recursive: true });
  const payload: StoredGitHubAuth = {
    login,
    token,
    savedAt: new Date().toISOString(),
  };
  await writeFile(AUTH_FILE_PATH, JSON.stringify(payload, null, 2), { mode: 0o600, encoding: "utf8" });
}

export async function clearStoredGitHubAuth(): Promise<void> {
  try {
    await rm(AUTH_FILE_PATH);
  } catch {
    // Ignore missing file.
  }
}
