/**
 * StaticContext adapter that converts file scan data into canonical contract StaticContext.
 * This adapter bridges the gap between the static scanner and the contract layer.
 */

import type { StaticContext, StaticSourceLine } from "../contracts/types";

/**
 * Precompiled line start positions for O(log n) line lookup.
 * Used internally by StaticContext for efficient line/column resolution.
 */
type LineIndexer = {
  lineStarts: number[];
  getLineIndex(offset: number): number;
};

/**
 * Creates a line indexer for efficient line-by-offset lookup.
 */
function createLineIndexer(content: string): LineIndexer {
  const lineStarts = [0];
  for (let index = 0; index < content.length; index += 1) {
    if (content[index] === "\n") {
      lineStarts.push(index + 1);
    }
  }

  return {
    lineStarts,
    getLineIndex(offset: number): number {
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
    },
  };
}

/**
 * Gets text content of a specific line from indexed line positions.
 */
function getLineText(
  content: string,
  lineStarts: number[],
  lineIndex: number
): string {
  const start = lineStarts[lineIndex] ?? 0;
  const end =
    lineIndex + 1 < lineStarts.length
      ? Math.max(start, (lineStarts[lineIndex + 1] ?? content.length) - 1)
      : content.length;
  return content.slice(start, end);
}

/**
 * Creates a canonical StaticContext adapter for static file analysis.
 * Converts file path and content into a context suitable for rule evaluation.
 *
 * @param filePath The normalized file path for location tracking
 * @param content The complete file content to analyze
 * @returns A StaticContext instance ready for rule evaluation
 */
export function createStaticContextAdapter(filePath: string, content: string): StaticContext {
  const indexer = createLineIndexer(content);

  return {
    filePath,
    content,

    getLineFromOffset(offset: number): StaticSourceLine {
      const safeOffset = Math.max(0, Math.min(offset, content.length));
      const lineIndex = indexer.getLineIndex(safeOffset);
      const lineStart = indexer.lineStarts[lineIndex] ?? 0;

      return {
        line: lineIndex + 1,
        column: safeOffset - lineStart + 1,
        text: getLineText(content, indexer.lineStarts, lineIndex),
      };
    },

    getWindow(start: number, end: number, padding: number): string {
      const safeStart = Math.max(0, start - padding);
      const safeEnd = Math.min(content.length, end + padding);
      return content.slice(safeStart, safeEnd);
    },
  };
}

/**
 * Adapts the legacy RuleContext type to StaticContext.
 * This allows existing code that creates RuleContext to work with StaticContext consumers.
 */
export function adaptRuleContextToStaticContext(ruleContext: any): StaticContext {
  // RuleContext and StaticContext have identical structure, so this is a simple cast
  return ruleContext as StaticContext;
}
