/**
 * AI Guard SDK - OpenAI Middleware Adapter
 * 
 * Provides middleware to intercept OpenAI API calls for security scanning.
 * Captures requests and responses, emits findings without blocking.
 */

import { getSDK } from "./ai-guard-sdk";
import type {
  CapturedRequest,
  CapturedResponse,
  ModelMetadata,
  DynamicFinding,
} from "./types";

/**
 * Wraps OpenAI client to intercept chat completion calls.
 * Usage:
 *   const openai = new OpenAI();
 *   const guardedClient = wrapOpenAIClient(openai);
 *   const response = await guardedClient.chat.completions.create(...);
 */
export function wrapOpenAIClient<T extends { chat: any }>(client: T): T {
  const sdk = getSDK();

  const originalCreate = client.chat.completions.create;

  client.chat.completions.create = async function (params: any) {
    // Capture request
    const request: CapturedRequest = {
      id: `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      tenantId: params?.metadata?.tenantId ?? params?.tenantId ?? "default",
      timestamp: Date.now(),
      method: "POST",
      url: "openai:chat.completions.create",
      headers: {
        "x-model": params.model || "",
      },
      body: {
        messages: params.messages,
        model: params.model,
        temperature: params.temperature,
        max_tokens: params.max_tokens,
      },
      bodySize: JSON.stringify(params).length,
    };

    let findings: DynamicFinding[] = [];

    try {
      // Call original method
      const response = await originalCreate.call(this, params);

      // Capture response
      const capturedResponse: CapturedResponse = {
        statusCode: 200,
        headers: {
          "content-type": "application/json",
        },
        body: {
          content: response.choices?.[0]?.message?.content || "",
          finish_reason: response.choices?.[0]?.finish_reason,
          usage: response.usage,
        },
        bodySize: JSON.stringify(response).length,
        durationMs: 0, // Would need to track this
      };

      const modelMetadata: ModelMetadata = {
        name: params.model || "unknown",
        provider: "openai",
      };

      // Scan (non-blocking, observe-only)
      findings = await sdk.scanRequestResponse(
        request,
        capturedResponse,
        modelMetadata
      );

      return response;
    } catch (err) {
      // Re-throw but still report error to SDK
      if (sdk.isEnabled()) {
        // Report error to SDK's error handler if configured
      }
      throw err;
    }
  };

  return client;
}

/**
 * Middleware function for Express/Next.js-style request handling.
 * Usage:
 *   app.post('/api/llm', aiGuardMiddleware(), handler);
 */
export function aiGuardMiddleware() {
  return async (
    req: any,
    res: any,
    next: () => void
  ) => {
    const sdk = getSDK();

    if (!sdk.isEnabled()) {
      return next();
    }

    // Capture request
    const request: CapturedRequest = {
      id: `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      tenantId:
        String(req.headers?.["x-tenant-id"] ?? req.body?.tenantId ?? "default"),
      timestamp: Date.now(),
      method: req.method || "POST",
      url: req.originalUrl || req.url || "",
      headers: sanitizeHeaders(req.headers || {}),
      body: req.body,
      bodySize: JSON.stringify(req.body).length,
    };

    // Intercept response
    const originalSend = res.send;
    let scanFindings: DynamicFinding[] = [];

    res.send = function (data: any) {
      // Parse response
      let responseBody: any = data;

      try {
        if (typeof data === "string") {
          try {
            responseBody = JSON.parse(data);
          } catch {
            responseBody = { content: data };
          }
        }
      } catch (err) {
        // If parsing fails, treat as raw text
        responseBody = { content: String(data) };
      }

      const capturedResponse: CapturedResponse = {
        statusCode: res.statusCode || 200,
        headers: res.getHeaders?.() || {},
        body: responseBody,
        bodySize: JSON.stringify(data).length,
        durationMs: 0, // Would need to track start time
      };

      const modelMetadata: ModelMetadata = {
        name: req.body?.model || "unknown",
        provider: "http",
      };

      // Scan (fire-and-forget)
      sdk.scanRequestResponse(request, capturedResponse, modelMetadata).catch(
        (err) => {
          if (sdk.isEnabled()) {
            const safeMessage = sdk.scrubForLog(
              err instanceof Error ? err.message : String(err)
            );
            console.error(`[AI Guard] Scanning error: ${safeMessage}`);
          }
        }
      );

      // Call original send
      return originalSend.call(this, data);
    };

    next();
  };
}

/**
 * Sanitizes headers by removing sensitive information.
 */
function sanitizeHeaders(headers: Record<string, any>): Record<string, string> {
  const sensitive = [
    "authorization",
    "x-api-key",
    "api-key",
    "x-auth-token",
    "x-token",
    "authentication",
  ];

  const sanitized: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (!sensitive.includes(key.toLowerCase())) {
      sanitized[key] = String(value);
    }
  }
  return sanitized;
}
