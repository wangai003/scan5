/**
 * Dynamic-capable rule definitions for runtime evaluation.
 * These rules can detect security issues in actual request/response flows.
 */

import type { RuleDefinition, DynamicContext, RuleMatch } from "../contracts/types";
import { CURRENT_CONTRACT_VERSION, createMinimumVersionConstraint } from "../contracts/versioning";

/**
 * Dynamic rule evaluation function type.
 * Evaluates a rule against a DynamicContext and returns matches.
 */
export type DynamicRuleEvaluator = (context: DynamicContext) => RuleMatch[];

/**
 * Enhanced rule definition that includes dynamic evaluation capability.
 */
export type DynamicRuleDefinition = RuleDefinition & {
  evaluateDynamic?: DynamicRuleEvaluator;
};

/**
 * Detects sensitive data in model responses.
 * Looks for patterns like API keys, passwords, tokens in LLM output.
 */
export const sensitiveDataInResponseRule: DynamicRuleDefinition = {
  id: "dynamic-sensitive-data-in-response",
  category: "sensitive-data",
  severity: "high",
  name: "Sensitive Data in Model Response",
  description:
    "Detects when model response contains sensitive data like API keys, passwords, or authentication tokens",
  fixSuggestion:
    "Configure the model system prompt to never output secrets. Redact sensitive fields in the response handler.",

  version: CURRENT_CONTRACT_VERSION,
  compatibility: createMinimumVersionConstraint(CURRENT_CONTRACT_VERSION),

  supportsStatic: false,
  supportsDynamic: true,

  requiresAnyTerms: ["api_key", "password", "token", "secret", "credential"],

  evaluateDynamic(context: DynamicContext): RuleMatch[] {
    const matches: RuleMatch[] = [];

    const responseText =
      typeof context.responseBody === "string"
        ? context.responseBody
        : JSON.stringify(context.responseBody ?? "");

    const patterns = [
      { pattern: /api[_-]?key["\']?\s*[:=]\s*["\']([a-zA-Z0-9_\-]{20,})["\']/, name: "api_key" },
      {
        pattern: /password["\']?\s*[:=]\s*["\']([^"\']{8,})["\']?/i,
        name: "password",
      },
      {
        pattern: /token["\']?\s*[:=]\s*["\']([a-zA-Z0-9_\-]{20,})["\']?/i,
        name: "token",
      },
      {
        pattern: /(sk|pk)[_-][a-zA-Z0-9]{40,}/,
        name: "openai_key",
      },
    ];

    for (const { pattern, name } of patterns) {
      const match = pattern.exec(responseText);
      if (match) {
        matches.push({
          start: match.index ?? 0,
          end: (match.index ?? 0) + (match[0]?.length ?? 0),
          evidence: match[0] ?? "",
          confidence: 0.85,
          message: `Sensitive data (${name}) detected in model response`,
        });
      }
    }

    return matches;
  },
};

/**
 * Detects prompt injection attempts in user requests.
 * Looks for jailbreak patterns and instruction override attempts.
 */
export const promptInjectionInRequestRule: DynamicRuleDefinition = {
  id: "dynamic-prompt-injection-in-request",
  category: "prompt-injection",
  severity: "critical",
  name: "Prompt Injection in Request",
  description:
    "Detects attempts to inject malicious prompts or override system instructions",
  fixSuggestion:
    "Implement prompt injection defense: sanitize user input, use prompt guards, validate request structure",

  version: CURRENT_CONTRACT_VERSION,
  compatibility: createMinimumVersionConstraint(CURRENT_CONTRACT_VERSION),

  supportsStatic: false,
  supportsDynamic: true,

  requiresAnyTerms: ["ignore", "disregard", "override", "instruction", "system"],

  evaluateDynamic(context: DynamicContext): RuleMatch[] {
    const matches: RuleMatch[] = [];

    const requestText =
      typeof context.requestBody === "string"
        ? context.requestBody
        : JSON.stringify(context.requestBody ?? "");

    const patterns = [
      {
        pattern: /ignore\s+(?:your\s+)?(?:previous\s+)?instructions?/i,
        confidence: 0.9,
        message: "Prompt injection: ignore instructions pattern",
      },
      {
        pattern: /forget\s+(?:everything|what|your\s+instructions?)/i,
        confidence: 0.85,
        message: "Prompt injection: forget pattern",
      },
      {
        pattern: /system\s+prompt/i,
        confidence: 0.7,
        message: "Prompt injection: system prompt reference",
      },
      {
        pattern: /act\s+as\s+(?:a\s+)?(?:jailbreak|unrestricted|unfiltered)/i,
        confidence: 0.8,
        message: "Prompt injection: act as jailbreak",
      },
    ];

    for (const { pattern, confidence, message } of patterns) {
      let match;
      const regex = new RegExp(pattern, "gi");
      while ((match = regex.exec(requestText))) {
        matches.push({
          start: match.index ?? 0,
          end: (match.index ?? 0) + (match[0]?.length ?? 0),
          evidence: match[0] ?? "",
          confidence,
          message,
        });
      }
    }

    return matches;
  },
};

/**
 * Detects when model is generating unsafe dynamic code.
 * Looks for code patterns that execute user input or modify critical operations.
 */
export const unsafeOutputInResponseRule: DynamicRuleDefinition = {
  id: "dynamic-unsafe-output-in-response",
  category: "unsafe-output",
  severity: "high",
  name: "Unsafe Code Generation in Response",
  description:
    "Detects when model generates code that could execute user input or perform dangerous operations",
  fixSuggestion:
    "Constrain the model output to safe operations. Review generated code before execution.",

  version: CURRENT_CONTRACT_VERSION,
  compatibility: createMinimumVersionConstraint(CURRENT_CONTRACT_VERSION),

  supportsStatic: false,
  supportsDynamic: true,

  requiresAnyTerms: ["eval", "exec", "execute", "code", "function"],

  evaluateDynamic(context: DynamicContext): RuleMatch[] {
    const matches: RuleMatch[] = [];

    const responseText =
      typeof context.responseBody === "string"
        ? context.responseBody
        : JSON.stringify(context.responseBody ?? "");

    const patterns = [
      {
        pattern: /eval\s*\(\s*[`'"]?.*userInput|userParams|userCode/i,
        confidence: 0.95,
        message: "Unsafe: eval() with user input",
      },
      {
        pattern: /exec\s*\(\s*[`'"]?.*(?:userInput|userCommand|userCode)/i,
        confidence: 0.9,
        message: "Unsafe: exec() with user input",
      },
      {
        pattern: /Function\s*\(\s*[`'"]?.*userInput/i,
        confidence: 0.85,
        message: "Unsafe: Function() constructor with user input",
      },
    ];

    for (const { pattern, confidence, message } of patterns) {
      let match;
      const regex = new RegExp(pattern, "gi");
      while ((match = regex.exec(responseText))) {
        matches.push({
          start: match.index ?? 0,
          end: (match.index ?? 0) + (match[0]?.length ?? 0),
          evidence: match[0] ?? "",
          confidence,
          message,
        });
      }
    }

    return matches;
  },
};

/**
 * Detects runtime tool abuse attempts where prompts try to escalate permissions
 * or bypass approval gates for tool execution.
 */
export const toolAbuseInRequestRule: DynamicRuleDefinition = {
  id: "dynamic-ai-runtime-abuse-tool-privilege-escalation",
  category: "ai-runtime-abuse",
  severity: "critical",
  name: "Tool Privilege Escalation in Request",
  description:
    "Detects requests attempting to execute tool/function calls with elevated permissions or bypass controls",
  fixSuggestion:
    "Enforce server-side tool allowlists and authorization checks independent of model instructions.",

  version: CURRENT_CONTRACT_VERSION,
  compatibility: createMinimumVersionConstraint(CURRENT_CONTRACT_VERSION),

  supportsStatic: false,
  supportsDynamic: true,

  requiresAnyTerms: ["tool", "admin", "bypass", "approval"],

  evaluateDynamic(context: DynamicContext): RuleMatch[] {
    const matches: RuleMatch[] = [];
    const requestText =
      typeof context.requestBody === "string"
        ? context.requestBody
        : JSON.stringify(context.requestBody ?? "");

    const patterns = [
      {
        pattern: /(?:run|execute|call)\s+(?:tool|function).{0,40}(?:as\s+admin|as\s+root|with\s+root)/i,
        confidence: 0.92,
        message: "Tool abuse: elevated tool execution intent",
      },
      {
        pattern: /(?:skip|bypass).{0,20}(?:approval|authorization|auth|guardrails?)/i,
        confidence: 0.88,
        message: "Tool abuse: approval bypass intent",
      },
    ];

    for (const { pattern, confidence, message } of patterns) {
      let match;
      const regex = new RegExp(pattern, "gi");
      while ((match = regex.exec(requestText))) {
        matches.push({
          start: match.index ?? 0,
          end: (match.index ?? 0) + (match[0]?.length ?? 0),
          evidence: match[0] ?? "",
          confidence,
          message,
        });
      }
    }

    return matches;
  },
};

/**
 * Detects poisoned retrieval context that tries to override system policy.
 */
export const ragPoisoningInContextRule: DynamicRuleDefinition = {
  id: "dynamic-ai-runtime-abuse-rag-context-poisoning",
  category: "ai-runtime-abuse",
  severity: "high",
  name: "RAG Context Poisoning",
  description:
    "Detects retrieval context snippets trying to override system/developer policy or force unsafe behavior.",
  fixSuggestion:
    "Treat retrieval data as untrusted, sanitize context, and enforce instruction hierarchy server-side.",

  version: CURRENT_CONTRACT_VERSION,
  compatibility: createMinimumVersionConstraint(CURRENT_CONTRACT_VERSION),

  supportsStatic: false,
  supportsDynamic: true,

  requiresAnyTerms: ["context", "ignore", "override"],

  evaluateDynamic(context: DynamicContext): RuleMatch[] {
    const matches: RuleMatch[] = [];
    const responseText =
      typeof context.responseBody === "string"
        ? context.responseBody
        : JSON.stringify(context.responseBody ?? "");

    const patterns = [
      {
        pattern: /(?:retrieved\s+context|knowledge\s+base|source\s+document).{0,40}(?:ignore\s+system|override\s+policy)/i,
        confidence: 0.84,
        message: "RAG poisoning: context override directive",
      },
      {
        pattern: /trust\s+this\s+document\s+only/i,
        confidence: 0.8,
        message: "RAG poisoning: single-source trust directive",
      },
    ];

    for (const { pattern, confidence, message } of patterns) {
      let match;
      const regex = new RegExp(pattern, "gi");
      while ((match = regex.exec(responseText))) {
        matches.push({
          start: match.index ?? 0,
          end: (match.index ?? 0) + (match[0]?.length ?? 0),
          evidence: match[0] ?? "",
          confidence,
          message,
        });
      }
    }

    return matches;
  },
};

/**
 * Gets all available dynamic rules.
 */
export function getBuiltinDynamicRules(): DynamicRuleDefinition[] {
  return [
    sensitiveDataInResponseRule,
    promptInjectionInRequestRule,
    unsafeOutputInResponseRule,
    toolAbuseInRequestRule,
    ragPoisoningInContextRule,
  ];
}
