#!/usr/bin/env node

import { Command } from "commander";
import { printExamples, printQuickstart } from "./commands/examples";
import {
  runAuthLoginCommand,
  runAuthLogoutCommand,
  runAuthStatusCommand,
  runRepoListCommand,
  runScanGitHubCommand,
} from "./commands/github";
import { runScanCommand } from "./commands/scan";
import { AppError, handleFatalError } from "./errors";
import { createLogger } from "./logging/logger";

type GlobalOptions = {
  verbose: boolean;
};

type ScanOptions = {
  html?: string;
  json?: string;
  sarif?: string;
  baseline?: string;
  ciDelta?: boolean;
  ref?: string;
  subdir?: string;
  githubTokenEnv?: string;
};

type AuthLoginOptions = {
  tokenEnv?: string;
};

type RepoListOptions = {
  limit?: string;
};

type ScanGitHubOptions = {
  repo?: string;
  ref?: string;
  subdir?: string;
  html?: string;
  json?: string;
  sarif?: string;
  baseline?: string;
  ciDelta?: boolean;
};

async function main(argv: string[]): Promise<void> {
  const program = new Command();

  program
    .name("ai-guard")
    .description("AI security scanner for prompt injection, secret exposure, API key leaks, and unsafe AI output")
    .version("0.1.0")
    .option("-v, --verbose", "Enable debug logs", false);

  program
    .command("scan")
    .alias("s")
    .argument("<path>", "File or directory path to scan")
    .description("Scan a local path or GitHub repository for AI security issues")
    .option("--html <path>", "Write a professional HTML audit report to the given file path")
    .option("--json <path>", "Write machine-readable JSON audit report to the given file path")
    .option("--sarif <path>", "Write SARIF 2.1.0 report for code scanning tools")
    .option("--baseline <path>", "Baseline JSON report used for delta comparison")
    .option("--ci-delta", "Fail if baseline delta introduces any new high/critical issues", false)
    .option("--ref <ref>", "For GitHub repositories, scan a specific branch, tag, or ref")
    .option("--subdir <path>", "Scan only a subdirectory within the target repository or directory")
    .option(
      "--github-token-env <name>",
      "Use a specific environment variable name for GitHub authentication tokens"
    )
    .action(async (targetPath: string, commandOptions: ScanOptions) => {
      const options = program.opts<GlobalOptions>();
      const logger = createLogger(options.verbose ? "debug" : "info");
      await runScanCommand(targetPath, logger, commandOptions);
    });

  const auth = program.command("auth").description("Authenticate AI Guard with GitHub for secure repository scanning");

  auth
    .command("login")
    .description("Sign in with GitHub (browser code flow) for authenticated repository selection and scanning")
    .option("--token-env <name>", "Fallback: environment variable containing a GitHub token (for example GITHUB_TOKEN)")
    .action(async (commandOptions: AuthLoginOptions) => {
      await runAuthLoginCommand(commandOptions);
    });

  auth
    .command("status")
    .description("Show current stored GitHub authentication session")
    .action(async () => {
      await runAuthStatusCommand();
    });

  auth
    .command("logout")
    .description("Clear stored GitHub authentication session")
    .action(async () => {
      await runAuthLogoutCommand();
    });

  const repo = program.command("repo").description("Repository discovery for authenticated GitHub users");

  repo
    .command("list")
    .description("List repositories accessible to the authenticated GitHub user")
    .option("--limit <number>", "Maximum repositories to display (1-100)")
    .action(async (commandOptions: RepoListOptions) => {
      await runRepoListCommand(commandOptions);
    });

  program
    .command("scan-github")
    .alias("sg")
    .description("Interactively select an authenticated GitHub repository and scan it")
    .option("--repo <owner/repo>", "Repository slug to scan directly without interactive selection")
    .option("--ref <ref>", "Scan a specific branch, tag, or ref")
    .option("--subdir <path>", "Scan only a subdirectory inside the selected repository")
    .option("--html <path>", "Write a professional HTML audit report to the given file path")
    .option("--json <path>", "Write machine-readable JSON audit report to the given file path")
    .option("--sarif <path>", "Write SARIF 2.1.0 report for code scanning tools")
    .option("--baseline <path>", "Baseline JSON report used for delta comparison")
    .option("--ci-delta", "Fail if baseline delta introduces any new high/critical issues", false)
    .action(async (commandOptions: ScanGitHubOptions) => {
      const options = program.opts<GlobalOptions>();
      const logger = createLogger(options.verbose ? "debug" : "info");
      await runScanGitHubCommand(logger, commandOptions);
    });

  program
    .command("examples")
    .description("Show practical usage examples")
    .action(() => {
      printExamples();
    });

  program
    .command("quickstart")
    .description("Show a <60 second first-run guide")
    .action(() => {
      printQuickstart();
    });

  program
    .command("help [command]")
    .description("Show help for a specific command")
    .action((commandName?: string) => {
      if (commandName) {
        const command = program.commands.find((item) => item.name() === commandName || item.alias() === commandName);
        if (!command) {
          throw new AppError("INVALID_CONFIG", `Unknown command: ${commandName}`, 2);
        }
        command.outputHelp();
        return;
      }
      program.outputHelp();
    });

  program.addHelpText(
    "after",
    `

Quick start:
  ai-guard quickstart

Examples:
  ai-guard scan ./src
  ai-guard scan https://github.com/owner/repo --ref main --subdir src
  ai-guard auth login
  ai-guard repo list
  ai-guard scan-github
  ai-guard scan ./src --html reports/scan-report.html

More examples:
  ai-guard examples
`
  );

  program.showHelpAfterError("\nRun 'ai-guard examples' for practical usage patterns.");

  if (argv.length <= 2) {
    program.outputHelp();
    return;
  }

  try {
    await program.parseAsync(argv);
  } catch (error: unknown) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(
      "UNEXPECTED_ERROR",
      error instanceof Error ? error.message : "Unknown fatal error",
      1
    );
  }
}

main(process.argv).catch((error: unknown) => {
  handleFatalError(error);
});
