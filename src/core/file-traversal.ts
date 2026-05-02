import { Dirent } from "node:fs";
import { lstat, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { AppError } from "../errors";

const DEFAULT_IGNORED_DIRS = new Set([".git", "node_modules", "dist", "coverage"]);

export type TraversalEntry = {
  filePath: string;
};

export type TraversalSummary = {
  targetPath: string;
  discoveredFiles: number;
};

export type TraversalResult = {
  entries: AsyncGenerator<TraversalEntry>;
  summary: Promise<TraversalSummary>;
};

function shouldIgnoreDirectory(name: string): boolean {
  return DEFAULT_IGNORED_DIRS.has(name);
}

async function validateTarget(targetPath: string): Promise<{ path: string; isFile: boolean }> {
  const resolved = resolve(targetPath);
  let targetStat;
  try {
    targetStat = await lstat(resolved);
  } catch {
    throw new AppError("INVALID_PATH", `Path does not exist: ${resolved}`, 2);
  }

  if (targetStat.isSymbolicLink()) {
    throw new AppError("INVALID_PATH", `Symlink targets are not allowed: ${resolved}`, 2);
  }
  if (targetStat.isFile()) {
    return { path: resolved, isFile: true };
  }
  if (targetStat.isDirectory()) {
    return { path: resolved, isFile: false };
  }

  throw new AppError("INVALID_PATH", `Unsupported target type: ${resolved}`, 2);
}

export async function createTraversal(targetPath: string): Promise<TraversalResult> {
  const target = await validateTarget(targetPath);

  let discoveredFiles = 0;
  let traversalFinishedResolve: ((value: TraversalSummary) => void) | undefined;

  const summary = new Promise<TraversalSummary>((resolveSummary) => {
    traversalFinishedResolve = resolveSummary;
  });

  async function* iterate(): AsyncGenerator<TraversalEntry> {
    if (target.isFile) {
      discoveredFiles += 1;
      yield { filePath: target.path };
      traversalFinishedResolve?.({
        targetPath: target.path,
        discoveredFiles,
      });
      return;
    }

    const directories: string[] = [target.path];

    while (directories.length > 0) {
      const currentDirectory = directories.pop();
      if (!currentDirectory) {
        continue;
      }

      const entries: Dirent[] = await readdir(currentDirectory, { withFileTypes: true });
      const sortedEntries = entries.slice().sort((a, b) => a.name.localeCompare(b.name));

      for (const entry of sortedEntries) {
        const entryPath = join(currentDirectory, entry.name);

        if (entry.isSymbolicLink()) {
          continue;
        }

        if (entry.isDirectory()) {
          if (!shouldIgnoreDirectory(entry.name)) {
            directories.push(entryPath);
          }
          continue;
        }

        if (!entry.isFile()) {
          continue;
        }

        discoveredFiles += 1;
        yield { filePath: entryPath };
      }
    }

    traversalFinishedResolve?.({
      targetPath: target.path,
      discoveredFiles,
    });
  }

  return {
    entries: iterate(),
    summary,
  };
}
