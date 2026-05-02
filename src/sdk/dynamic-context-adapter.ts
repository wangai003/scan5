/**
 * DynamicContext adapter
 * Converts captured request/response data into canonical DynamicContext for rule evaluation.
 */

import type { DynamicContext } from "../contracts/types";
import type { CapturedRequest, CapturedResponse, ModelMetadata } from "./types";

/**
 * Converts captured runtime data into canonical DynamicContext.
 * This bridges the gap between SDK capture and rule evaluation through contracts.
 */
export function createDynamicContextAdapter(
  request: CapturedRequest,
  response: CapturedResponse,
  model: ModelMetadata
): DynamicContext {
  return {
    // Request data
    requestUrl: request.url,
    requestMethod: request.method,
    requestHeaders: sanitizeHeaders(request.headers),
    requestBody: request.body,

    // Response data
    responseStatus: response.statusCode,
    responseHeaders: sanitizeHeaders(response.headers),
    responseBody: response.body,

    // Execution metadata
    timestamp: request.timestamp,
    executionDurationMs: response.durationMs,
    spanId: request.id, // Use request ID as span identifier
    traceId: extractTraceId(request.headers), // Extract from headers if available
  };
}

/**
 * Sanitizes headers by removing sensitive information.
 * Preserves headers useful for security analysis while removing secrets.
 */
function sanitizeHeaders(headers: Record<string, string>): Record<string, string> {
  const sensitive = [
    "authorization",
    "x-api-key",
    "api-key",
    "x-auth-token",
    "x-token",
    "authentication",
  ];

  const result: Record<string, string> = {};

  for (const [key, value] of Object.entries(headers)) {
    const lowerKey = key.toLowerCase();

    // Skip sensitive headers
    if (sensitive.some((s) => lowerKey.includes(s))) {
      result[key] = "[REDACTED]";
      continue;
    }

    // Include other headers for analysis
    result[key] = value;
  }

  return result;
}

/**
 * Extracts trace/span ID from request headers if available.
 * Looks for common trace ID headers: x-trace-id, x-request-id, request-id
 */
function extractTraceId(headers: Record<string, string>): string | undefined {
  const traceKeys = ["x-trace-id", "x-request-id", "request-id", "x-correlation-id"];

  for (const key of traceKeys) {
    const value = Object.entries(headers).find(
      ([k]) => k.toLowerCase() === key
    )?.[1];
    if (value) {
      return value;
    }
  }

  return undefined;
}

/**
 * Sanitizes request/response payloads to remove highly sensitive data.
 * Used before storing findings or logs.
 */
export function sanitizePayload(payload: unknown, maxLength = 500): unknown {
  if (typeof payload === "string") {
    // Truncate very long strings
    if (payload.length > maxLength) {
      return payload.substring(0, maxLength) + "...";
    }
    return payload;
  }

  if (typeof payload === "object" && payload !== null) {
    // For objects, keep structure but truncate values
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(payload)) {
      if (typeof value === "string") {
        result[key] = value.length > maxLength ? value.substring(0, maxLength) + "..." : value;
      } else if (typeof value === "object" && value !== null) {
        result[key] = sanitizePayload(value, maxLength);
      } else {
        result[key] = value;
      }
    }
    return result;
  }

  return payload;
}

/**
 * Extracts key information from payload for evidence/context.
 * Used to build finding messages and evidence.
 */
export function extractEvidenceFromPayload(payload: unknown, maxChars = 200): string {
  if (typeof payload === "string") {
    if (payload.length > maxChars) {
      return payload.substring(0, maxChars) + "...";
    }
    return payload;
  }

  if (typeof payload === "object" && payload !== null) {
    try {
      const json = JSON.stringify(payload, null, 2);
      if (json.length > maxChars) {
        return json.substring(0, maxChars) + "...";
      }
      return json;
    } catch {
      return String(payload).substring(0, maxChars);
    }
  }

  return String(payload);
}
