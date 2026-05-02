import { Dirent } from "node:fs";
import { lstat, readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { AppError } from "../errors";

export type ScanCollectionSummary = {
  targetPath: string;
  totalFiles: number;
  totalBytes: number;
  elapsedMs: number;
};

const DEFAULT_IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "coverage",
]);

function shouldIgnoreDirectory(name: string): boolean {
  return DEFAULT_IGNORED_DIRS.has(name);
}

async function collectFromDirectory(dirPath: string): Promise<{ files: number; bytes: number }> {
  const entries: Dirent[] = await readdir(dirPath, { withFileTypes: true });
  const sorted = entries.slice().sort((a, b) => a.name.localeCompare(b.name));
  let files = 0;
  let bytes = 0;

  for (const entry of sorted) {
    const entryPath = join(dirPath, entry.name);

    if (entry.isSymbolicLink()) {
      continue;
    }

    if (entry.isDirectory()) {
      if (shouldIgnoreDirectory(entry.name)) {
        continue;
      }
      const nested = await collectFromDirectory(entryPath);
      files += nested.files;
      bytes += nested.bytes;
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    const meta = await stat(entryPath);
    files += 1;
    bytes += meta.size;
  }

  return { files, bytes };
}

export async function collectScanTargets(
  pathInput: string
): Promise<ScanCollectionSummary> {
  const targetPath = resolve(pathInput);
  let targetStat;
  try {
    targetStat = await lstat(targetPath);
  } catch {
    throw new AppError("INVALID_PATH", `Path does not exist: ${targetPath}`, 2);
  }

  if (targetStat.isSymbolicLink()) {
    throw new AppError("INVALID_PATH", `Symlink targets are not allowed: ${targetPath}`, 2);
  }

  if (targetStat.isFile()) {
    return {
      targetPath,
      totalFiles: 1,
      totalBytes: targetStat.size,
      elapsedMs: 0,
    };
  }

  if (!targetStat.isDirectory()) {
    throw new AppError("INVALID_PATH", `Unsupported target type: ${targetPath}`, 2);
  }

  const result = await collectFromDirectory(targetPath);

  return {
    targetPath,
    totalFiles: result.files,
    totalBytes: result.bytes,
    elapsedMs: 0,
  };
}
