import "server-only";

type LogLevel = "info" | "warn" | "error";

type LogContext = Record<string, unknown>;

function serializeError(value: unknown) {
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack };
  }
  return value;
}

function emit(level: LogLevel, message: string, context?: LogContext) {
  const payload = {
    level,
    message,
    time: new Date().toISOString(),
    ...(context
      ? {
          context: Object.fromEntries(
            Object.entries(context).map(([key, value]) => [
              key,
              key === "error" ? serializeError(value) : value,
            ]),
          ),
        }
      : {}),
  };

  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (message: string, context?: LogContext) => emit("info", message, context),
  warn: (message: string, context?: LogContext) => emit("warn", message, context),
  error: (message: string, context?: LogContext) => emit("error", message, context),
};
