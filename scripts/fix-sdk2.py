import sys, re

with open("src/sdk/ai-guard-sdk.ts", "r") as f:
    content = f.read()

# The region between "// Create runtime context" and "setEnabled" is corrupted.
# Replace it with the correct implementation.

pattern = r'    // Create runtime context\n.*?(?=  /\*\*\n   \* (?:Sets|Gets) the enabled))'
# Use a simpler approach: find the bad block by known start/end markers

START = "    // Create runtime context\n    const context: RuntimeContext = {\n      request: safeRequest,\n      response: safeResponse,\n      model,"
END = "\n  /**\n   * Determines if this request should be sampled"

i_start = content.find(START)
i_end = content.find(END, i_start)

if i_start == -1:
    print("ERROR: START not found", file=sys.stderr)
    sys.exit(1)
if i_end == -1:
    print("ERROR: END not found", file=sys.stderr)
    sys.exit(1)

CORRECT_BLOCK = (
    "    // Create runtime context\n"
    "    const context: RuntimeContext = {\n"
    "      request: safeRequest,\n"
    "      response: safeResponse,\n"
    "      model,\n"
    "      executionStartMs: performance.now(),\n"
    "      evaluationDeadlineMs: performance.now() + this.config.evaluationTimeoutMs,\n"
    "    };\n"
    "\n"
    "    // Evaluate (non-blocking, observe-only)\n"
    "    const findings = await this.evaluator.evaluate(context);\n"
    "\n"
    "    return findings;\n"
    "  }"
)

content = content[:i_start] + CORRECT_BLOCK + content[i_end:]

with open("src/sdk/ai-guard-sdk.ts", "w") as f:
    f.write(content)

print("Done, file length:", len(content.splitlines()), "lines")
