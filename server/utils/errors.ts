import { ZodError } from "zod";

export type ErrorCode =
  | "BAD_REQUEST" | "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "VALIDATION_ERROR"
  | "PAYLOAD_TOO_LARGE" | "UNSUPPORTED_MEDIA_TYPE" | "RATE_LIMITED" | "ACCOUNT_INACTIVE" | "INTERNAL_ERROR" | "SERVICE_UNAVAILABLE";

const STATUS: Record<ErrorCode, number> = {
  BAD_REQUEST: 400, UNAUTHENTICATED: 401, FORBIDDEN: 403, ACCOUNT_INACTIVE: 403, NOT_FOUND: 404, CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413, UNSUPPORTED_MEDIA_TYPE: 415, VALIDATION_ERROR: 422, RATE_LIMITED: 429,
  INTERNAL_ERROR: 500, SERVICE_UNAVAILABLE: 503,
};

export type ErrorDetail = { path?: string; message: string; code?: string };

export class AppError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details: ErrorDetail[] = [],
    /** Extra response headers, e.g. Retry-After. */
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
    this.status = STATUS[code];
  }
}

export const badRequest = (m = "The request is invalid.", d?: ErrorDetail[]) => new AppError("BAD_REQUEST", m, d);
export const unauthenticated = (m = "Please sign in to continue.") => new AppError("UNAUTHENTICATED", m);
export const forbidden = (m = "You do not have permission to do this.") => new AppError("FORBIDDEN", m);
export const notFound = (what = "Resource") => new AppError("NOT_FOUND", `${what} not found.`);
export const conflict = (m: string, d?: ErrorDetail[]) => new AppError("CONFLICT", m, d);
export const invalid = (m = "Please check the submitted information.", d?: ErrorDetail[]) => new AppError("VALIDATION_ERROR", m, d);

/** Turns any thrown value into a safe AppError. Raw internals never reach the client. */
export function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  if (e instanceof ZodError) {
    return invalid(undefined, e.issues.map((i) => ({ path: i.path.join("."), message: i.message, code: i.code })));
  }
  const err = e as { name?: string; code?: number; keyPattern?: Record<string, unknown> };
  if (err?.code === 11000) {
    return conflict("This record already exists.", Object.keys(err.keyPattern ?? {}).map((k) => ({ path: k, message: "already in use" })));
  }
  if (err?.name === "CastError" || err?.name === "BSONError") return badRequest("An identifier in the request is malformed.");
  if (err?.name === "ValidationError") return invalid();
  if (err?.name === "MongoServerSelectionError" || err?.name === "MongoNetworkError") {
    return new AppError("SERVICE_UNAVAILABLE", "The service is temporarily unavailable. Please try again shortly.");
  }
  return new AppError("INTERNAL_ERROR", "Something went wrong on our side. Please try again.");
}
