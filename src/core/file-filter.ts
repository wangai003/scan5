import { basename, extname } from "node:path";

const DEFAULT_EXTENSIONS = new Set([".js", ".ts"]);

export type FileFilter = {
  isSupported(filePath: string): boolean;
  supportedExtensions(): readonly string[];
};

export function createDefaultFileFilter(): FileFilter {
  const supported = new Set(DEFAULT_EXTENSIONS);

  return {
    isSupported(filePath: string): boolean {
      const name = basename(filePath).toLowerCase();
      const extension = extname(filePath).toLowerCase();
      if (!supported.has(extension)) {
        return false;
      }
      if (name.endsWith(".min.js") || name.endsWith(".d.ts")) {
        return false;
      }
      return true;
    },
    supportedExtensions(): readonly string[] {
      return Array.from(supported).sort();
    },
  };
}
