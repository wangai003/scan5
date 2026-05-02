/**
 * AI Guard SDK - Usage Examples
 * 
 * Demonstrates how to integrate and use the SDK in different scenarios.
 */

import { getSDK, AIGuardSDK, wrapOpenAIClient } from "./index";

/**
 * Example 1: Basic SDK initialization and scanning
 */
export async function example1_basicScanning() {
  console.log("Example 1: Basic Scanning\n");

  // Initialize SDK
  const sdk = new AIGuardSDK({
    onFinding: (finding) => {
      console.log(`Finding: [${finding.severity}] ${finding.message}`);
    },
  });

  // Scan a request/response
  const findings = await sdk.scanRequestResponse(
    {
      id: "req_123",
      timestamp: Date.now(),
      method: "POST",
      url: "http://api.example.com/chat",
      headers: { "content-type": "application/json" },
      body: "SELECT * FROM users;",
      bodySize: 20,
    },
    {
      statusCode: 200,
      headers: { "content-type": "application/json" },
      body: "Query results...",
      bodySize: 16,
      durationMs: 100,
    },
    {
      name: "gpt-4",
      provider: "openai",
    }
  );

  console.log(`Found ${findings.length} findings\n`);
}

/**
 * Example 2: Global SDK singleton with configuration
 */
export async function example2_globalSDK() {
  console.log("Example 2: Global SDK\n");

  // Configure global SDK once
  const sdk = getSDK({
    evaluationTimeoutMs: 50,
    sampleRatePercent: 100,
    onFinding: (finding) => {
      console.log(
        `[${finding.category}] ${finding.message} (confidence: ${finding.confidence})`
      );
    },
    onError: (error) => {
      console.error("Scanning error:", error);
    },
  });

  // Get diagnostics
  const diagnostics = sdk.getDiagnostics();
  console.log(`SDK enabled: ${diagnostics.enabled}`);
  console.log(`Rules loaded: ${diagnostics.rulesLoaded}`);
  console.log(`Sample rate: ${diagnostics.config.sampleRatePercent}%\n`);
}

/**
 * Example 3: OpenAI client wrapping
 */
export async function example3_openAIIntegration() {
  console.log("Example 3: OpenAI Integration\n");

  // Configure SDK
  getSDK({
    onFinding: (finding) => {
      console.log(`Security finding: ${finding.message}`);
    },
  });

  // Mock OpenAI client (in real usage, import from "openai")
  const mockOpenAIClient = {
    chat: {
      completions: {
        create: async (params: any) => ({
          choices: [{ message: { content: "Response" }, finish_reason: "stop" }],
          usage: { total_tokens: 50 },
        }),
      },
    },
  };

  // Wrap client
  const guardedClient = wrapOpenAIClient(mockOpenAIClient);

  // Use normally - scanning happens automatically
  const response = await guardedClient.chat.completions.create({
    model: "gpt-4",
    messages: [{ role: "user", content: "Hello!" }],
  });

  console.log(`Response: ${response.choices[0]?.message?.content}\n`);
}

/**
 * Example 4: Sampling and performance
 */
export async function example4_sampling() {
  console.log("Example 4: Sampling\n");

  // Only sample 10% of requests
  const sdk = new AIGuardSDK({
    sampleRatePercent: 10,
    evaluationTimeoutMs: 50,
  });

  let scannedCount = 0;

  // Simulate 100 requests
  for (let i = 0; i < 100; i++) {
    const findings = await sdk.scanRequestResponse(
      {
        id: `req_${i}`,
        timestamp: Date.now(),
        method: "POST",
        url: "http://api.example.com/chat",
        headers: {},
        body: `User query ${i}`,
        bodySize: 15,
      },
      {
        statusCode: 200,
        headers: {},
        body: `Response ${i}`,
        bodySize: 10,
        durationMs: 50,
      },
      {
        name: "gpt-4",
        provider: "openai",
      }
    );

    if (findings.length >= 0) {
      // Findings array was populated (request was sampled)
      scannedCount++;
    }
  }

  const stats = sdk.getStats();
  console.log(`Scanned ${stats.requestsEvaluated} out of 100 requests`);
  console.log(`Total findings: ${stats.totalFindingsEmitted}`);
  console.log(`Average evaluation time: ${stats.averageEvaluationTimeMs.toFixed(2)}ms\n`);
}

/**
 * Example 5: Statistics and diagnostics
 */
export async function example5_statistics() {
  console.log("Example 5: Statistics\n");

  const sdk = new AIGuardSDK({
    evaluationTimeoutMs: 50,
  });

  // Scan multiple requests
  for (let i = 0; i < 5; i++) {
    await sdk.scanRequestResponse(
      {
        id: `req_${i}`,
        timestamp: Date.now(),
        method: "POST",
        url: "http://api.example.com/chat",
        headers: {},
        body: "Test query",
        bodySize: 10,
      },
      {
        statusCode: 200,
        headers: {},
        body: "Response",
        bodySize: 8,
        durationMs: 50,
      },
      {
        name: "gpt-4",
        provider: "openai",
      }
    );
  }

  // Get statistics
  const stats = sdk.getStats();
  console.log("Statistics:");
  console.log(`  Evaluated: ${stats.requestsEvaluated}`);
  console.log(`  Skipped: ${stats.requestsSkipped}`);
  console.log(`  Findings: ${stats.totalFindingsEmitted}`);
  console.log(`  Total time: ${stats.totalEvaluationTimeMs.toFixed(2)}ms`);
  console.log(`  Average time: ${stats.averageEvaluationTimeMs.toFixed(2)}ms`);
  console.log(`  Errors: ${stats.errorCount}\n`);

  // Get diagnostics
  const diagnostics = sdk.getDiagnostics();
  console.log("Diagnostics:");
  console.log(`  Enabled: ${diagnostics.enabled}`);
  console.log(`  Rules loaded: ${diagnostics.rulesLoaded}`);
  console.log(
    `  Evaluation timeout: ${diagnostics.config.evaluationTimeoutMs}ms`
  );
}

/**
 * Example 6: Enable/disable toggling
 */
export async function example6_toggle() {
  console.log("Example 6: Enable/Disable Toggle\n");

  const sdk = new AIGuardSDK();

  console.log(`Initially enabled: ${sdk.isEnabled()}`);

  // Disable SDK
  sdk.setEnabled(false);
  console.log(`After setEnabled(false): ${sdk.isEnabled()}`);

  // Scan while disabled (completes immediately)
  const start = performance.now();
  await sdk.scanRequestResponse(
    {
      id: "req_disabled",
      timestamp: Date.now(),
      method: "POST",
      url: "http://api.example.com/chat",
      headers: {},
      body: "Test",
      bodySize: 4,
    },
    {
      statusCode: 200,
      headers: {},
      body: "Response",
      bodySize: 8,
      durationMs: 50,
    },
    {
      name: "gpt-4",
      provider: "openai",
    }
  );
  const disabledTime = performance.now() - start;

  // Re-enable SDK
  sdk.setEnabled(true);
  console.log(`After setEnabled(true): ${sdk.isEnabled()}`);
  console.log(`Disabled scan time: ${disabledTime.toFixed(2)}ms (should be very fast)\n`);
}

/**
 * Run all examples
 */
export async function runAllExamples() {
  try {
    await example1_basicScanning();
    await example2_globalSDK();
    await example3_openAIIntegration();
    await example4_sampling();
    await example5_statistics();
    await example6_toggle();
    console.log("All examples completed!\n");
  } catch (error) {
    console.error("Error running examples:", error);
  }
}

// Run examples if this file is executed directly
if (require.main === module) {
  runAllExamples().catch(console.error);
}
