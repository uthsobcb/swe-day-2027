const SENSITIVE = /pass(word)?|token|secret|credential|authorization|cookie|hash|otp|pin|card|mongodb_uri|apikey|api_key/i;
const MAX_DEPTH = 6;

/** Deep-copies a value with sensitive keys replaced. Used by the logger and the audit log. */
export function redact(value: unknown, depth = 0): unknown {
  if (value == null || typeof value !== "object") return value;
  if (depth > MAX_DEPTH) return "[truncated]";
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (typeof (value as { toHexString?: unknown }).toHexString === "function") return String(value);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) out[k] = SENSITIVE.test(k) ? "[redacted]" : redact(v, depth + 1);
  return out;
}

/** Hides credentials embedded in connection strings. */
export const scrubUri = (s: string) => s.replace(/\/\/[^@/]+@/g, "//[redacted]@");

type Level = "debug" | "info" | "warn" | "error";

function write(level: Level, msg: string, fields?: Record<string, unknown>) {
  if (process.env.NODE_ENV === "test" && level !== "error") return;
  const line = JSON.stringify({ level, time: new Date().toISOString(), msg: scrubUri(msg), ...(redact(fields ?? {}) as object) });
  (level === "error" ? console.error : level === "warn" ? console.warn : console.log)(line);
}

/** Structured JSON logs. Fields are redacted; never pass request bodies wholesale. */
export const logger = {
  debug: (m: string, f?: Record<string, unknown>) => write("debug", m, f),
  info: (m: string, f?: Record<string, unknown>) => write("info", m, f),
  warn: (m: string, f?: Record<string, unknown>) => write("warn", m, f),
  error: (m: string, f?: Record<string, unknown>) => write("error", m, f),
};

export const errorFields = (e: unknown) =>
  e instanceof Error ? { error: { name: e.name, message: scrubUri(e.message), stack: process.env.NODE_ENV === "production" ? undefined : e.stack } } : { error: String(e) };
