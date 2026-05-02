export type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export type Logger = {
  debug(message: string): void;
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
};

function formatLine(level: LogLevel, message: string): string {
  const timestamp = new Date().toISOString();
  return `${timestamp} ${level.toUpperCase()} ${message}`;
}

export function createLogger(level: LogLevel): Logger {
  const minimum = LEVEL_ORDER[level];

  function shouldLog(current: LogLevel): boolean {
    return LEVEL_ORDER[current] >= minimum;
  }

  return {
    debug(message: string): void {
      if (!shouldLog("debug")) {
        return;
      }
      process.stderr.write(`${formatLine("debug", message)}\n`);
    },
    info(message: string): void {
      if (!shouldLog("info")) {
        return;
      }
      process.stderr.write(`${formatLine("info", message)}\n`);
    },
    warn(message: string): void {
      if (!shouldLog("warn")) {
        return;
      }
      process.stderr.write(`${formatLine("warn", message)}\n`);
    },
    error(message: string): void {
      if (!shouldLog("error")) {
        return;
      }
      process.stderr.write(`${formatLine("error", message)}\n`);
    },
  };
}
