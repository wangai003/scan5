# AI Guard User Guide (Beginner Friendly)

This guide is written for people who are new to security tools and may be new to coding workflows.

By the end, you will know exactly how to:

1. install AI Guard,
2. run scans on your files and GitHub repos,
3. read reports,
4. use AI Guard in applications through the SDK,
5. use CI/release workflows,
6. troubleshoot common issues.

## 1. What AI Guard Is

AI Guard is a security scanner for AI application development.

It has two main parts:

1. CLI (Command Line Interface): scans source code and repositories.
2. SDK (Software Development Kit): watches live request/response traffic in your app.

Think of it like this:

- CLI = security checks on code before deploy.
- SDK = security checks during runtime behavior.

## 2. What AI Guard Detects

AI Guard currently checks for:

1. Prompt injection patterns
2. Sensitive data exposure
3. API key leakage
4. Unsafe AI output handling
5. AI runtime abuse
6. Tool argument injection
7. Tool privilege escalation prompts
8. RAG context poisoning signals

## 3. Before You Start

## 3.1 You Need

1. A computer with Node.js 20+ installed.
2. Access to a terminal.
3. This project checked out locally.

If you are installing for normal usage (not developing AI Guard itself), you do NOT need this repo.

## 3.2 Confirm Node Version

Run:

```bash
node -v
```

If version is lower than 20, install a newer Node.js.

## 4. First-Time Setup

For normal users worldwide, install from npm:

```bash
npm install -g @scan5/ai-guard
```

Or run without global install:

```bash
npx @scan5/ai-guard --help
```

For contributors working from this repository, run:

```bash
npm install
npm run build
```

This installs dependencies and compiles TypeScript into runnable JavaScript in `dist`.

## 5. Quickest Possible Scan

Scan your source directory:

```bash
node dist/cli.js scan ./src
```

You will see:

1. how many issues were found,
2. severity counts,
3. file + line references,
4. fix suggestions.

## 6. CLI Commands (Step by Step)

## 6.1 Basic Command Shape

```bash
ai-guard scan <path>
```

`<path>` can be:

1. a file,
2. a folder,
3. a GitHub repo URL.

If `ai-guard` command is not globally available yet, use:

```bash
node dist/cli.js scan <path>
```

## 6.2 Local Folder Scan

```bash
ai-guard scan ./src
```

## 6.3 Scan Only One Subfolder

```bash
ai-guard scan ./repo --subdir packages/security
```

## 6.4 Scan a Public GitHub Repository

First authenticate so repository access is tied to your GitHub identity:

```bash
ai-guard auth login
```

This opens GitHub device login: you visit the shown URL, enter the one-time code, approve access, and return to the terminal.

Optional: list repositories you can access:

```bash
ai-guard repo list
```

Then scan a specific repository URL:

```bash
ai-guard scan https://github.com/owner/repo
```

## 6.5 Scan Specific Branch/Tag

```bash
ai-guard scan https://github.com/owner/repo --ref main
```

## 6.6 Scan Specific Branch + Subfolder

```bash
ai-guard scan https://github.com/owner/repo --ref main --subdir src
```

## 6.7 Scan a Private GitHub Repository

You must authenticate first and then scan.

Recommended (no manual token handling):

```bash
ai-guard auth login
ai-guard scan https://github.com/owner/private-repo
```

Advanced fallback (for CI or non-interactive environments):

Supported default token names:

1. `AI_GUARD_GITHUB_TOKEN`
2. `GITHUB_TOKEN`

Or use custom token variable name:

```bash
export TEAM_GH_TOKEN=your_github_token
ai-guard auth login --token-env TEAM_GH_TOKEN
ai-guard scan https://github.com/owner/private-repo
```

The scan runs only if your authenticated GitHub identity has access to that repository.

## 6.8 Verbose Logging (More Detail)

```bash
ai-guard --verbose scan ./src
```

Use this when debugging failures.

## 6.9 Interactive Repository Selection (Recommended)

After login, you can select a repository from your accessible list directly in the terminal:

```bash
ai-guard scan-github
```

You can also scan directly by slug without typing full URL:

```bash
ai-guard scan-github --repo owner/repo --ref main --subdir src
```

## 7. Report Formats

AI Guard supports multiple output formats.

## 7.1 Console Output (Default)

No extra flag needed.

Shows:

1. issue list,
2. severity,
3. evidence snippet,
4. fix guidance.

## 7.2 HTML Report

```bash
ai-guard scan ./src --html reports/scan-report.html
```

Open the generated file in a browser.

## 7.3 JSON Report (Machine Readable)

```bash
ai-guard scan ./src --json reports/scan-report.json
```

Use this for automation or custom dashboards.

## 7.4 SARIF Report (Security Tool Standard)

```bash
ai-guard scan ./src --sarif reports/scan-report.sarif
```

Use SARIF in code scanning systems and CI pipelines.

## 7.5 Generate All Formats Together

```bash
ai-guard scan ./src \
  --html reports/scan-report.html \
  --json reports/scan-report.json \
  --sarif reports/scan-report.sarif
```

## 8. Delta Mode (Only New Risk)

Delta mode compares current scan against a baseline JSON report.

## 8.1 Step 1: Create Baseline

```bash
ai-guard scan ./src --json reports/baseline.json
```

## 8.2 Step 2: Compare Current Scan to Baseline

```bash
ai-guard scan ./src --baseline reports/baseline.json --json reports/current.json
```

Console output includes delta summary:

1. new issues,
2. resolved issues,
3. unchanged issues,
4. new high/critical count.

## 8.3 CI Delta Gate (Fail on New High/Critical)

```bash
ai-guard scan ./src --baseline reports/baseline.json --ci-delta
```

If new high/critical issues exist, command exits with failure.

## 9. Help and Learning Commands

```bash
ai-guard --help
ai-guard help scan
ai-guard quickstart
ai-guard examples
```

Use these when unsure about command syntax.

## 10. Exit Codes (What Success/Failure Means)

1. `0` = success
2. `1` = runtime failure / quality gate failure
3. `2` = input or configuration problem

## 11. SDK Overview

Use the SDK to inspect runtime behavior inside your application.

Best for:

1. APIs using LLMs,
2. chat backends,
3. agent workflows,
4. model tool-calling pipelines.

## 12. SDK Quick Start (Safe Production Defaults)

```typescript
import { AIGuardSDK, FileAuditSink } from "@scan5/ai-guard/sdk";

const sdk = new AIGuardSDK({
  environment: "production",
  capturePayloads: false,
  privacyControls: {
    accessControl: {
      enforceTenantIsolation: true,
      allowCrossTenantReadForAdmins: true,
      tenantRoles: {
        "tenant-a": "reader",
        "sec-admin": "admin",
      },
    },
  },
  auditSink: new FileAuditSink({
    filePath: "/var/log/ai-guard/audit.ndjson",
  }),
  onFinding: (finding) => {
    console.log(`${finding.severity.toUpperCase()} ${finding.ruleId}: ${finding.message}`);
  },
});
```

Important:

1. `capturePayloads` defaults to `false`.
2. In `environment: "production"`, tenant isolation must be enabled.
3. Use persistent audit sink in production.

## 13. SDK Scan Method (Manual Use)

You can call scan manually:

```typescript
await sdk.scanRequestResponse(request, response, modelMetadata);
```

Where:

1. `request` contains method/url/body metadata,
2. `response` contains status/body metadata,
3. `modelMetadata` contains model/provider info.

## 14. Express Middleware Integration

```typescript
import express from "express";
import { AIGuardSDK, aiGuardMiddleware } from "@scan5/ai-guard/sdk";

const app = express();
const sdk = new AIGuardSDK();
app.use(aiGuardMiddleware(sdk));
```

This makes runtime scanning automatic around requests.

## 15. OpenAI Client Wrapping

```typescript
import OpenAI from "openai";
import { AIGuardSDK, wrapOpenAIClient } from "@scan5/ai-guard/sdk";

const sdk = new AIGuardSDK();
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const guardedClient = wrapOpenAIClient(openai, sdk);
```

## 16. SDK Diagnostics and Stats

Use diagnostics to inspect health:

```typescript
const diagnostics = sdk.getDiagnostics();
console.log(diagnostics);
```

Use stats for counters:

```typescript
const stats = sdk.getStats();
console.log(stats);
```

Reset stats when needed:

```typescript
sdk.resetStats();
```

Enable/disable scanning at runtime:

```typescript
sdk.setEnabled(false);
sdk.setEnabled(true);
```

## 17. Unified Findings and Triage

AI Guard can combine static and dynamic findings.

Core ideas:

1. deduplication,
2. cross-plane correlation,
3. severity promotion,
4. triage summaries.

Feedback loop features include:

1. mark findings as true-positive / false-positive / acceptable-risk,
2. confidence recalibration,
3. disputed and confirmed filters.

## 18. Quality and Verification Commands

Run full test suite:

```bash
npm test
```

Run release verification gates:

```bash
npm run verify
```

Faster verification without benchmark:

```bash
npm run verify:fast
```

## 19. Release Workflow Commands

Check package release artifacts:

```bash
npm run publish:check
npm run smoke:release
```

Prepare full release locally:

```bash
npm run release:prepare
```

## 20. Canary Release Flow (Recommended)

Use canary before full GA.

## 20.1 Canary Publish

```bash
git tag v0.1.0-rc.1
git push origin v0.1.0-rc.1
```

This triggers canary workflow and publishes to npm `next` tag.

## 20.2 Install Canary

```bash
npm install @scan5/ai-guard@next
```

## 20.3 Promote Tested Canary to Latest

Use GitHub workflow: Promote Canary To Latest.

Input version example:

```text
0.1.0-rc.1
```

This moves npm dist-tag to `latest` without republishing artifact.

## 21. Troubleshooting (Beginner Checklist)

## 21.1 Command Not Found

If `ai-guard` is not found, run using Node path:

```bash
node dist/cli.js scan ./src
```

## 21.2 Build Errors

```bash
npm install
npm run build
```

If still failing, check Node version is 20+.

## 21.3 No Findings When You Expect Findings

1. Confirm you scanned the correct folder.
2. Use `--verbose` mode.
3. Verify file extensions are supported.
4. For SDK, check sampling is not set too low.

## 21.4 Private GitHub Scan Fails

1. Ensure token env var exists.
2. Use `--github-token-env` with exact variable name.
3. Re-run with `--verbose`.

## 21.5 CI Delta Fails Unexpectedly

1. Confirm baseline JSON is valid.
2. Regenerate baseline from trusted branch.
3. Re-run scan with same path/ref/subdir used for baseline.

## 22. Suggested First Week Adoption Plan

Day 1:

1. Install and build.
2. Scan one local folder.
3. Generate HTML and JSON report.

Day 2:

1. Add SARIF output in CI artifacts.
2. Create baseline JSON.
3. Try `--ci-delta` in a test branch.

Day 3:

1. Integrate SDK in one non-critical service.
2. Enable diagnostics logging.
3. Verify no runtime regressions.

Day 4:

1. Enable persistent audit sink.
2. Configure tenant roles and isolation.
3. Validate startup guardrail in production-like env.

Day 5:

1. Run `npm run verify`.
2. Publish canary release.
3. Test canary in staging with real traffic patterns.

## 23. Glossary

1. CLI: terminal command tool.
2. SDK: code library inside your app.
3. SARIF: standard JSON format for security findings.
4. Baseline: previous report used for delta comparison.
5. Delta: difference between two scans.
6. Canary release: limited release before full rollout.
7. Dist-tag: npm channel name (`next`, `latest`).
8. Tenant isolation: strict separation of customer data.

## 24. Where to Read Next

1. Main CLI reference in `README.md`
2. SDK focused reference in `SDK_README.md`
3. Production checklist in `docs/operations/phase8-production-readiness.md`
4. Rollback plan in `docs/operations/phase8-rollback-plan.md`
5. Phase 9 execution details in `docs/operations/phase9-execution-report.md`
