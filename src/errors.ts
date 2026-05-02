export class AppError extends Error {
  readonly code: string;
  readonly exitCode: number;
  readonly hint?: string;

  constructor(code: string, message: string, exitCode = 1, hint?: string) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.exitCode = exitCode;
    this.hint = hint;
  }
}

const CODE_HINTS: Record<string, string> = {
  INVALID_PATH: "Verify the path exists and points to a file or directory.",
  EMPTY_TARGET: "Try scanning a directory containing .js or .ts files, or use --subdir to narrow scope.",
  INVALID_SUBDIR: "Use a relative subdirectory path inside the target (example: --subdir src/security).",
  INVALID_GITHUB_URL: "Use a GitHub URL like https://github.com/owner/repo.",
  INVALID_GITHUB_TOKEN_ENV: "Provide a valid env var name like TEAM_GITHUB_TOKEN.",
  GIT_CLONE_FAILED: "For private repos set AI_GUARD_GITHUB_TOKEN, GITHUB_TOKEN, or use --github-token-env.",
  INVALID_CONFIG: "Review command options and configuration values.",
  INVALID_RULE: "Check custom rule metadata and required fields.",
  INVALID_RULE_PLUGIN: "Check plugin metadata and ensure ids are unique.",
  UNEXPECTED_ERROR: "Re-run with --verbose and review stack trace context.",
};

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }

  if (error instanceof Error) {
    return new AppError("UNEXPECTED_ERROR", error.message, 1);
  }

  return new AppError("UNEXPECTED_ERROR", "Unknown fatal error", 1);
}

export function handleFatalError(error: unknown): never {
  const appError = toAppError(error);
  process.stderr.write(`Error [${appError.code}]: ${appError.message}\n`);
  const hint = appError.hint ?? CODE_HINTS[appError.code];
  if (hint) {
    process.stderr.write(`Hint: ${hint}\n`);
  }
  process.stderr.write("Help: Run 'ai-guard --help' or 'ai-guard examples' for usage guidance.\n");
  process.exit(appError.exitCode);
  throw appError;
}
