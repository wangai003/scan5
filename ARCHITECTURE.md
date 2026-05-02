# AI Guard SDK Architecture

## Overview

The AI Guard SDK provides runtime security monitoring for LLM applications without blocking execution. It operates in **observe-only mode**, analyzing requests and responses to detect potential security issues while allowing the application to continue normally.

## System Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                    Application Layer                          │
│  (OpenAI client, Express handlers, custom integrations)      │
└────────────────────┬─────────────────────────────────────────┘
                     │
                     ▼
┌──────────────────────────────────────────────────────────────┐
│              Middleware Integration Layer                     │
│  ├─ wrapOpenAIClient                                         │
│  ├─ aiGuardMiddleware (Express)                              │
│  └─ Custom middleware adapters                               │
└────────────────────┬─────────────────────────────────────────┘
                     │ Captured request/response
                     ▼
┌──────────────────────────────────────────────────────────────┐
│                 AIGuardSDK Runtime                            │
│  ├─ Config management (enable/disable, sampling, timeout)    │
│  ├─ Sampling logic (percentage-based)                        │
│  └─ Statistics tracking                                       │
└────────────────────┬─────────────────────────────────────────┘
                     │ DynamicContext
                     ▼
┌──────────────────────────────────────────────────────────────┐
│              DynamicEvaluator Engine                          │
│  ├─ Rule evaluation with timeouts                            │
│  ├─ Execution guards (memory, time)                          │
│  ├─ Finding emission                                         │
│  └─ Error handling                                           │
└────────────────────┬─────────────────────────────────────────┘
                     │ DynamicContext
                     ▼
┌──────────────────────────────────────────────────────────────┐
│             Dynamic Rule Definitions                          │
│  ├─ SQL Injection detection                                  │
│  ├─ Prompt injection detection                               │
│  ├─ Sensitive data detection                                 │
│  ├─ Command injection detection                              │
│  └─ Custom rules                                             │
└────────────────────┬─────────────────────────────────────────┘
                     │ RuleMatch[]
                     ▼
┌──────────────────────────────────────────────────────────────┐
│           DynamicFinding → Canonical Schema                  │
│  (For callbacks, logging, observability platforms)           │
└──────────────────────────────────────────────────────────────┘
```

## Components

### 1. SDK Entry Point (`ai-guard-sdk.ts`)

**Responsibilities:**
- Manages SDK configuration and lifecycle
- Handles enable/disable toggles
- Implements sampling logic
- Coordinates with DynamicEvaluator
- Tracks statistics

**Key Methods:**
- `scanRequestResponse()` - Main scanning interface
- `setEnabled()`/`isEnabled()` - Runtime control
- `getStats()`/`resetStats()` - Statistics management
- `getDiagnostics()` - System introspection

### 2. Middleware Adapters (`middleware.ts`)

**Responsibilities:**
- Integrate with popular frameworks
- Capture request/response data
- Coordinate scanning asynchronously

**Adapters:**
- `wrapOpenAIClient()` - OpenAI SDK integration
- `aiGuardMiddleware()` - Express/Next.js middleware

### 3. Dynamic Evaluator (`dynamic-evaluator.ts`)

**Responsibilities:**
- Execute rule evaluation with timeouts
- Manage rule lifecycle
- Emit findings via callbacks
- Track per-rule statistics
- Handle errors gracefully

**Key Features:**
- Timeout protection (stops evaluation if time exceeded)
- Non-blocking execution (async)
- Fire-and-forget finding emission
- Statistics aggregation

### 4. Context Adapter (`dynamic-context-adapter.ts`)

**Responsibilities:**
- Convert captured SDK data to contract types
- Sanitize sensitive headers
- Extract trace IDs
- Bridge SDK types and rule evaluation

### 5. Dynamic Rules (`dynamic-rules.ts`)

**Responsibilities:**
- Define security patterns
- Implement rule evaluation logic
- Set severity and categorization

**Rule Examples:**
- `sensitiveDataInResponseRule` - Detects API keys, passwords
- `promptInjectionInRequestRule` - Detects injection attempts

### 6. Type System (`types.ts`)

Defines public API types:
- `SDKConfig` - Configuration options
- `CapturedRequest`/`CapturedResponse` - HTTP capture data
- `ModelMetadata` - LLM information
- `DynamicFinding` - Security finding schema
- `SDKStats` - Runtime statistics

## Data Flow

### Happy Path: Normal Scan

1. **Capture Phase**
   - Middleware intercepts request/response
   - Creates `CapturedRequest` and `CapturedResponse`
   - Includes HTTP method, URL, headers, body

2. **SDK Processing**
   - `scanRequestResponse()` receives captured data
   - Checks if enabled/sample rate applies
   - Creates `RuntimeContext`

3. **Evaluation Phase**
   - `DynamicEvaluator.evaluate()` executes rules
   - Convert to `DynamicContext` via adapter
   - Each rule gets runtime budget (timeout)

4. **Finding Emission**
   - Matching rules emit `DynamicFinding` objects
   - Findings sent to callback immediately
   - All findings collected and returned

5. **Statistics Update**
   - Execution time tracked
   - Finding count incremented
   - Per-rule statistics updated

### Edge Case: Timeout

1. Rule evaluation starts with deadline
2. Each rule checks elapsed time
3. When deadline exceeded, stop evaluating new rules
4. Return findings collected so far
5. Mark timeout in statistics

### Edge Case: Disabled

1. `isEnabled()` check fails
2. Return empty array immediately
3. Zero overhead (no rule execution)

## Performance Characteristics

### Overhead Budget

- **Target**: <1% latency addition
- **Timeout Default**: 50ms
- **Mechanisms:**
  - Configurable evaluation timeout
  - Sampling to reduce evaluation frequency
  - Fast path when disabled

### Memory

- **Bounded**: Rules operate on string windows, not full payloads
- **Configurable**: `maxPayloadBytes` limits capture size
- **Stateless**: Each evaluation independent

### CPU

- **Pattern Matching**: Optimized regexes on bounded text
- **Async Execution**: Non-blocking via promises
- **Timeout Aware**: Stops evaluation when time expires

## Configuration

```typescript
interface SDKConfig {
  enabled?: boolean;                    // Enable/disable
  evaluationTimeoutMs?: number;         // Rule evaluation budget
  maxPayloadBytes?: number;             // Max capture size
  sampleRatePercent?: number;           // Sampling frequency
  capturePayloads?: boolean;            // Capture bodies
  onFinding?: (finding) => void;        // Finding callback
  onError?: (error) => void;            // Error callback
}
```

## Integration Patterns

### Pattern 1: Direct Instantiation

```typescript
const sdk = new AIGuardSDK(config);
const findings = await sdk.scanRequestResponse(req, res, model);
```

### Pattern 2: Global Singleton

```typescript
const sdk = getSDK(config);  // Once
const findings = await sdk.scanRequestResponse(req, res, model);
```

### Pattern 3: Wrapped Client

```typescript
getSDK(config);  // Configure globally
const client = wrapOpenAIClient(openai);
const response = await client.chat.completions.create(params);
```

### Pattern 4: Express Middleware

```typescript
getSDK(config);
app.use(aiGuardMiddleware());
app.post('/api/chat', handler);
```

## Testing Strategy

### Unit Tests

- SDK initialization and configuration
- Sampling logic verification
- Statistics tracking
- Enable/disable toggling

### Integration Tests

- End-to-end scanning (SDK + evaluator + rules)
- Middleware integration
- Finding emission callback
- Timeout enforcement

### Performance Tests

- Evaluate time vs rule count
- Evaluate time vs payload size
- Memory usage under load

## Extension Points

### Custom Rules

1. Define rule matching logic
2. Implement `evaluateDynamic()` function
3. Register with evaluator

### Custom Middleware

1. Capture request/response
2. Call `sdk.scanRequestResponse()`
3. Handle findings in callback

### Custom Finding Targets

1. Implement onFinding callback
2. Send findings to logging/alerting system
3. Integrate with observability

## Failure Modes

### Rule Evaluation Error

- Caught and logged
- Doesn't block finding of other rules
- Error count incremented
- Evaluation continues

### Timeout Exceeded

- Stops evaluating further rules
- Returns findings collected so far
- Timeout count incremented
- SDK continues normally

### Callback Error

- Caught and logged
- Doesn't block evaluation
- Error count incremented
- Next finding processed

### Disabled SDK

- Returns immediately
- Zero overhead
- Statistics not updated
- Useful for feature flags

## Thread Safety

- Stateless evaluation (no shared mutable state)
- Each call independent context
- Safe for concurrent requests
- No locks needed

## Security Considerations

- Rules evaluated in isolated context
- No access to application state
- Payloads sanitized before analysis
- Sensitive headers filtered
- Never blocks execution

## Future Extensibility

- Pluggable rule engines
- Custom finding schemas
- Integration with SIEM systems
- Machine learning rule adaptation
- Real-time rule updates
