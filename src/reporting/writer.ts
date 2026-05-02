import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { AuditReport } from "./schema";
import { generateHtmlReport } from "./html-generator";
import { generateSarifReport } from "./sarif-generator";

export async function writeHtmlReport(outputPath: string, report: AuditReport): Promise<string> {
  const absolutePath = resolve(outputPath);
  await mkdir(dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, generateHtmlReport(report), "utf8");
  return absolutePath;
}

export async function writeJsonReport(outputPath: string, report: AuditReport): Promise<string> {
  const absolutePath = resolve(outputPath);
  await mkdir(dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, JSON.stringify(report, null, 2), "utf8");
  return absolutePath;
}

export async function writeSarifReport(outputPath: string, report: AuditReport): Promise<string> {
  const absolutePath = resolve(outputPath);
  await mkdir(dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, JSON.stringify(generateSarifReport(report), null, 2), "utf8");
  return absolutePath;
}
