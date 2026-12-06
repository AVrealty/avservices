type LogOptions = {
  environment?: string;
  requestId?: string;
  method?: string;
  path?: string;
};

function redact(text: string): string {
  let result = text
    .replace(/\bpostgres(?:ql)?:\/\/[^\s"'<>]+/gi, "[REDACTED_DATABASE_URL]")
    .replace(/(https?:\/\/)[^\s/@]+:[^\s/@]+@/gi, "$1[REDACTED]@")
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 [REDACTED]")
    .replace(/\b((?:set-)?cookie):[^\r\n]*/gi, "$1: [REDACTED]")
    .replace(/\bparams:\s*[\s\S]*/gi, "params: [REDACTED]")
    .replace(
      /((?:password(?:_hash)?|authorization|(?:set-)?cookie|csrf[_-]?secret|client[_-]?secret|smtp[_-]?pass|(?:access|refresh|id)[_-]?token|verification[_ -]?code|code_verifier|token|code|state|nonce|signature)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;&]+)/gi,
      "$1[REDACTED]",
    );

  for (const [key, value] of Object.entries(process.env)) {
    if (
      value &&
      value.length >= 4 &&
      /password|secret|token|database_url|smtp_(?:pass|user)/i.test(key)
    ) {
      result = result.split(value).join("[REDACTED]");
    }
  }

  return result;
}

function errorDetails(error: unknown, depth = 0): Record<string, unknown> {
  if (!error || typeof error !== "object") return { message: redact(String(error)) };

  const source = error as Record<string, unknown>;
  const details: Record<string, unknown> = {};

  for (const field of [
    "name",
    "message",
    "code",
    "errno",
    "syscall",
    "hostname",
    "responseCode",
    "status",
    "statusCode",
    "severity",
    "constraint",
    "table",
    "column",
  ]) {
    const value = source[field];
    if (typeof value === "string") details[field] = redact(value);
    else if (typeof value === "number") details[field] = value;
  }

  // Validation issues may contain submitted values; report fields/codes only.
  if (source.name === "ZodError" && Array.isArray(source.issues)) {
    details.message = "Input validation failed";
    details.fields = source.issues.map((issue: { path?: unknown[]; code?: string }) => ({
      path: issue.path?.map(String).join("."),
      code: issue.code,
    }));
  }

  if (typeof source.stack === "string") {
    // Keep diagnostic frames without repeating a raw multi-line error message.
    details.stack = redact(
      source.stack
        .split("\n")
        .filter((line) => /^\s*at\s/.test(line))
        .join("\n"),
    );
  }

  if (source.cause !== undefined && source.cause !== error && depth < 3) {
    details.cause = errorDetails(source.cause, depth + 1);
  }

  return details;
}

export function logError(message: string, error: unknown, options: LogOptions = {}): void {
  const environment = options.environment ?? process.env.NODE_ENV ?? "development";
  const summary = options.requestId ? `${message} [request ${options.requestId}]` : message;

  if (environment === "development") {
    console.error(summary, {
      ...(options.method ? { method: options.method } : {}),
      ...(options.path ? { path: redact(options.path.split(/[?#]/)[0]) } : {}),
      ...errorDetails(error),
    });
  } else {
    console.error(summary);
  }
}
