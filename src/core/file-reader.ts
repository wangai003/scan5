import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { AppError } from "../errors";

export type ReadTextResult =
  | {
      kind: "ok";
      content: string;
      bytesRead: number;
    }
  | {
      kind: "skipped-large";
      bytesRead: number;
    };

export type FileReader = {
  readText(filePath: string): Promise<ReadTextResult>;
};

export type FileReaderOptions = {
  maxFileBytes: number;
};

export function createFileReader(options: FileReaderOptions): FileReader {
  const maxFileBytes = options.maxFileBytes;
  if (!Number.isFinite(maxFileBytes) || maxFileBytes <= 0) {
    throw new AppError("INVALID_CONFIG", "maxFileBytes must be a positive number", 2);
  }

  return {
    async readText(filePath: string): Promise<ReadTextResult> {
      let fileSize = 0;
      try {
        const metadata = await stat(filePath);
        fileSize = metadata.size;
      } catch (error: unknown) {
        throw new AppError(
          "FILE_STAT_FAILED",
          `Failed to stat file: ${filePath} (${error instanceof Error ? error.message : "unknown error"})`,
          1
        );
      }

      if (fileSize > maxFileBytes) {
        return {
          kind: "skipped-large",
          bytesRead: fileSize,
        };
      }

      return new Promise<ReadTextResult>((resolve, reject) => {
        const chunks: string[] = [];
        const stream = createReadStream(filePath, { encoding: "utf8" });

        stream.on("data", (chunk: string | Buffer) => {
          chunks.push(typeof chunk === "string" ? chunk : chunk.toString("utf8"));
        });

        stream.on("error", (error: Error) => {
          reject(
            new AppError(
              "FILE_READ_FAILED",
              `Failed to read file: ${filePath} (${error.message})`,
              1
            )
          );
        });

        stream.on("end", () => {
          resolve({
            kind: "ok",
            content: chunks.join(""),
            bytesRead: fileSize,
          });
        });
      });
    },
  };
}
