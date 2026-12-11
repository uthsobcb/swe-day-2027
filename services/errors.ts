export type ServiceErrorCode =
  | "network" | "validation" | "forbidden" | "not_found" | "conflict" | "simulated" | "unavailable" | "unauthenticated" | "rate_limited";

export class ServiceError extends Error {
  constructor(
    public code: ServiceErrorCode,
    message: string,
    /** Field-level problems from the API ({ path, message }). */
    public details: { path?: string; message: string }[] = [],
  ) {
    super(message);
  }
}
