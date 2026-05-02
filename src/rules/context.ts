import type { RuleContext, SourceLine } from "./types";

function buildLineStarts(content: string): number[] {
  const starts = [0];
  for (let index = 0; index < content.length; index += 1) {
    if (content[index] === "\n") {
      starts.push(index + 1);
    }
  }
  return starts;
}

function findLine(lineStarts: number[], offset: number): number {
  let low = 0;
  let high = lineStarts.length - 1;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const value = lineStarts[mid] ?? 0;
    const nextValue =
      mid + 1 < lineStarts.length
        ? (lineStarts[mid + 1] ?? Number.MAX_SAFE_INTEGER)
        : Number.MAX_SAFE_INTEGER;

    if (offset >= value && offset < nextValue) {
      return mid;
    }

    if (offset < value) {
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }

  return 0;
}

function lineTextFromIndex(content: string, lineStarts: number[], lineIndex: number): string {
  const start = lineStarts[lineIndex] ?? 0;
  const end =
    lineIndex + 1 < lineStarts.length
      ? Math.max(start, (lineStarts[lineIndex + 1] ?? content.length) - 1)
      : content.length;
  return content.slice(start, end);
}

export function createRuleContext(filePath: string, content: string): RuleContext {
  const lineStarts = buildLineStarts(content);

  return {
    filePath,
    content,
    getLineFromOffset(offset: number): SourceLine {
      const safeOffset = Math.max(0, Math.min(offset, content.length));
      const lineIndex = findLine(lineStarts, safeOffset);
      const lineStart = lineStarts[lineIndex] ?? 0;
      return {
        line: lineIndex + 1,
        column: safeOffset - lineStart + 1,
        text: lineTextFromIndex(content, lineStarts, lineIndex),
      };
    },
    getWindow(start: number, end: number, padding: number): string {
      const safeStart = Math.max(0, start - padding);
      const safeEnd = Math.min(content.length, end + padding);
      return content.slice(safeStart, safeEnd);
    },
  };
}
