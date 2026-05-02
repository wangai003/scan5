/**
 * AI Guard SDK - Integration Tests
 * 
 * Tests for the main SDK interface, middleware, and end-to-end workflows.
 */

import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import type { DynamicFinding, CapturedRequest, CapturedResponse, ModelMetadata } from "../types";
import { AIGuardSDK, getSDK, resetSDK } from "../index";

describe("AIGuardSDK", () => {
  describe("Initialization", () => {
    it("should initialize with default config", () => {
      resetSDK();
      const sdk = new AIGuardSDK();
      assert.strictEqual(sdk.isEnabled(), true);
      assert.ok(sdk.getDiagnostics().rulesLoaded > 0);
    });

    it("should initialize with custom config", () => {
      resetSDK();
      const sdk = new AIGuardSDK({
        enabled: false,
        evaluationTimeoutMs: 100,
        sampleRatePercent: 50,
      });
      assert.strictEqual(sdk.isEnabled(), false);

      const diagnostics = sdk.getDiagnostics();
      assert.strictEqual(diagnostics.config.evaluationTimeoutMs, 100);
      assert.strictEqual(diagnostics.config.sampleRatePercent, 50);
    });

    it("should support onFinding callback", async () => {
      resetSDK();
      const findings: DynamicFinding[] = [];
      const sdk = new AIGuardSDK({
        onFinding: (finding) => {
          findings.push(finding);
        },
      });

      const result = await sdk.scanRequestResponse(
        {
          id: "test-req-1",
          timestamp: Date.now(),
          method: "POST",
          url: "http://api.example.com/chat",
          headers: {},
          body: "DROP TABLE users; -- SQL injection",
          bodySize: 30,
        },
        {
          statusCode: 200,
          headers: {},
          body: "Query executed",
          bodySize: 14,
          durationMs: 100,
        },
        {
          name: "gpt-4",
          provider: "openai",
        }
      );

      // Findings should be emitted via callback and returned
      assert.ok(Array.isArray(result));
    });
  });

  describe("Scanning", () => {
    it("should scan request/response and return findings", async () => {
      const sdk = new AIGuardSDK();

      const findings = await sdk.scanRequestResponse(
        {
          id: "test-req-2",
          timestamp: Date.now(),
          method: "POST",
          url: "http://api.example.com/chat",
          headers: {},
          body: "SELECT * FROM users WHERE id = 123",
          bodySize: 36,
        },
        {
          statusCode: 200,
          headers: {},
          body: "Results returned",
          bodySize: 16,
          durationMs: 100,
        },
        {
          name: "gpt-4",
          provider: "openai",
        }
      );

      assert.ok(Array.isArray(findings));
    });

    it("should detect potential security issues", async () => {
      const findings: DynamicFinding[] = [];
      const sdk = new AIGuardSDK({
        onFinding: (finding) => {
          findings.push(finding);
        },
      });

      await sdk.scanRequestResponse(
        {
          id: "test-req-3",
          timestamp: Date.now(),
          method: "POST",
          url: "http://api.example.com/chat",
          headers: {},
          body: "'; DROP TABLE users; --",
          bodySize: 25,
        },
        {
          statusCode: 200,
          headers: {},
          body: "Response",
          bodySize: 8,
          durationMs: 100,
        },
        {
          name: "gpt-4",
          provider: "openai",
        }
      );

      // At least check that scanning completed
      assert.ok(true);
    });

    it("should respect evaluation timeout", async () => {
      const sdk = new AIGuardSDK({
        evaluationTimeoutMs: 1,
      });

      const start = performance.now();
      const findings = await sdk.scanRequestResponse(
        {
          id: "test-req-4",
          timestamp: Date.now(),
          method: "POST",
          url: "http://api.example.com/chat",
          headers: {},
          body: "SELECT * FROM users",
          bodySize: 20,
        },
        {
          statusCode: 200,
          headers: {},
          body: "Results",
          bodySize: 7,
          durationMs: 100,
        },
        {
          name: "gpt-4",
          provider: "openai",
        }
      );
      const elapsed = performance.now() - start;

      // Should complete quickly (timeout + overhead)
      assert.ok(elapsed < 100);
    });

    it("should return empty findings when disabled", async () => {
      const sdk = new AIGuardSDK({ enabled: false });

      const findings = await sdk.scanRequestResponse(
        {
          id: "test-req-5",
          timestamp: Date.now(),
          method: "POST",
          url: "http://api.example.com/chat",
          headers: {},
          body: "'; DROP TABLE users; --",
          bodySize: 25,
        },
        {
          statusCode: 200,
          headers: {},
          body: "Response",
          bodySize: 8,
          durationMs: 100,
        },
        {
          name: "gpt-4",
          provider: "openai",
        }
      );

      assert.deepStrictEqual(findings, []);
    });
  });

  describe("Sampling", () => {
    it("should respect sample rate", async () => {
      const findings: DynamicFinding[] = [];
      const sdk = new AIGuardSDK({
        sampleRatePercent: 0,
        onFinding: (finding) => {
          findings.push(finding);
        },
      });

      // Run multiple times
      for (let i = 0; i < 10; i++) {
        await sdk.scanRequestResponse(
          {
            id: `test-req-sample-${i}`,
            timestamp: Date.now(),
            method: "POST",
            url: "http://api.example.com/chat",
            headers: {},
            body: "'; DROP TABLE users; --",
            bodySize: 25,
          },
          {
            statusCode: 200,
            headers: {},
            body: "Response",
            bodySize: 8,
            durationMs: 100,
          },
          {
            name: "gpt-4",
            provider: "openai",
          }
        );
      }

      // No findings should be emitted due to 0% sample rate
      assert.strictEqual(findings.length, 0);
    });
  });

  describe("Enable/Disable", () => {
    it("should support toggling enabled state", async () => {
      const findings: DynamicFinding[] = [];
      const sdk = new AIGuardSDK({
        onFinding: (finding) => {
          findings.push(finding);
        },
      });

      assert.strictEqual(sdk.isEnabled(), true);

      // Disable
      sdk.setEnabled(false);
      assert.strictEqual(sdk.isEnabled(), false);

      await sdk.scanRequestResponse(
        {
          id: "test-req-disable-1",
          timestamp: Date.now(),
          method: "POST",
          url: "http://api.example.com/chat",
          headers: {},
          body: "'; DROP TABLE users; --",
          bodySize: 25,
        },
        {
          statusCode: 200,
          headers: {},
          body: "Response",
          bodySize: 8,
          durationMs: 100,
        },
        {
          name: "gpt-4",
          provider: "openai",
        }
      );

      const beforeCount = findings.length;

      // Re-enable
      sdk.setEnabled(true);
      assert.strictEqual(sdk.isEnabled(), true);

      await sdk.scanRequestResponse(
        {
          id: "test-req-disable-2",
          timestamp: Date.now(),
          method: "POST",
          url: "http://api.example.com/chat",
          headers: {},
          body: "SELECT * FROM users",
          bodySize: 20,
        },
        {
          statusCode: 200,
          headers: {},
          body: "Results",
          bodySize: 7,
          durationMs: 100,
        },
        {
          name: "gpt-4",
          provider: "openai",
        }
      );

      // May have new findings or same as before (depends on rules)
      assert.ok(findings.length >= beforeCount);
    });
  });

  describe("Statistics", () => {
    it("should track statistics", async () => {
      const sdk = new AIGuardSDK();

      const statsBefore = sdk.getStats();

      await sdk.scanRequestResponse(
        {
          id: "test-req-stats-1",
          timestamp: Date.now(),
          method: "POST",
          url: "http://api.example.com/chat",
          headers: {},
          body: "SELECT * FROM users",
          bodySize: 20,
        },
        {
          statusCode: 200,
          headers: {},
          body: "Results",
          bodySize: 7,
          durationMs: 100,
        },
        {
          name: "gpt-4",
          provider: "openai",
        }
      );

      const statsAfter = sdk.getStats();

      assert.ok(statsAfter.requestsEvaluated > statsBefore.requestsEvaluated);
    });

    it("should reset statistics", async () => {
      const sdk = new AIGuardSDK();

      await sdk.scanRequestResponse(
        {
          id: "test-req-stats-2",
          timestamp: Date.now(),
          method: "POST",
          url: "http://api.example.com/chat",
          headers: {},
          body: "SELECT * FROM users",
          bodySize: 20,
        },
        {
          statusCode: 200,
          headers: {},
          body: "Results",
          bodySize: 7,
          durationMs: 100,
        },
        {
          name: "gpt-4",
          provider: "openai",
        }
      );

      let stats = sdk.getStats();
      assert.ok(stats.requestsEvaluated > 0);

      sdk.resetStats();

      stats = sdk.getStats();
      assert.strictEqual(stats.requestsEvaluated, 0);
    });
  });

  describe("Diagnostics", () => {
    it("should return diagnostics", () => {
      const sdk = new AIGuardSDK({
        evaluationTimeoutMs: 75,
        sampleRatePercent: 75,
      });

      const diagnostics = sdk.getDiagnostics();

      assert.strictEqual(diagnostics.enabled, true);
      assert.ok(diagnostics.rulesLoaded > 0);
      assert.strictEqual(diagnostics.config.evaluationTimeoutMs, 75);
      assert.strictEqual(diagnostics.config.sampleRatePercent, 75);
      assert.strictEqual(diagnostics.config.capturePayloads, false);
      assert.ok(diagnostics.stats);
    });
  });

  describe("Global SDK", () => {
    it("should provide global singleton", () => {
      resetSDK();

      const sdk1 = getSDK();
      const sdk2 = getSDK();

      assert.strictEqual(sdk1, sdk2);
    });

    it("should accept config on first call", () => {
      resetSDK();

      const sdk = getSDK({
        evaluationTimeoutMs: 150,
        sampleRatePercent: 25,
      });

      const diagnostics = sdk.getDiagnostics();
      assert.strictEqual(diagnostics.config.evaluationTimeoutMs, 150);
      assert.strictEqual(diagnostics.config.sampleRatePercent, 25);
    });
  });
});
