import "server-only";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { connectDb } from "@/server/database/connection";
import { getActor, type Actor } from "@/server/security/authentication";
import { checkCsrf } from "@/server/security/csrf";
import { AppError, toAppError } from "./errors";
import { errorFields, logger } from "./logger";

const DEFAULT_BODY_LIMIT = 64 * 1024;

export type Ctx<P> = {
  req: Request;
  params: P;
  requestId: string;
  url: URL;
  /** Memoized: the authenticated caller (fresh from the DB) or null. */
  actor(): Promise<Actor | null>;
  /** Reads, size-limits and validates a JSON body. Unknown keys are rejected by strict schemas. */
  body<S extends z.ZodType>(schema: S): Promise<z.infer<S>>;
  /** Validates query parameters against a schema. */
  query<S extends z.ZodType>(schema: S): z.infer<S>;
};

type Options = {
  /** Skip the Origin check. Only for endpoints authenticated by something other than cookies (cron, webhooks). */
  csrf?: boolean;
  bodyLimit?: number;
  /** Public, cacheable GETs set their own Cache-Control. */
  cacheControl?: string;
};

/** Marks a handler's return as a full Response (files, redirects) instead of JSON data. */
export class RawResponse {
  constructor(readonly response: Response) {}
}

export type Result = { data: unknown; status?: number; meta?: Record<string, unknown>; headers?: Record<string, string> };

/** Success value with a non-200 status or pagination meta. */
export const created = (data: unknown): Result => ({ data, status: 201 });
export const accepted = (data: unknown = { accepted: true }): Result => ({ data, status: 202 });
export const withMeta = (data: unknown, meta: Record<string, unknown>): Result => ({ data, meta });

const isResult = (v: unknown): v is Result => !!v && typeof v === "object" && "data" in v && Object.keys(v).every((k) => ["data", "status", "meta", "headers"].includes(k));

/**
 * Wraps every /api/v1 route handler: request ID, DB connection, CSRF, body limits, uniform
 * JSON envelopes, typed error mapping and logging. Handlers stay thin and just return data.
 */
export function route<P = Record<string, string>>(handler: (ctx: Ctx<P>) => Promise<unknown>, opts: Options = {}) {
  return async (req: Request, context?: { params?: Promise<P> }): Promise<Response> => {
    const inbound = req.headers.get("x-request-id");
    const requestId = inbound && /^[\w-]{8,64}$/.test(inbound) ? inbound : `req_${randomUUID().replace(/-/g, "")}`;
    const url = new URL(req.url);
    const started = Date.now();
    let actorPromise: Promise<Actor | null> | undefined;

    const ctx: Ctx<P> = {
      req,
      url,
      requestId,
      params: ((await context?.params) ?? {}) as P,
      actor: () => (actorPromise ??= getActor()),
      async body(schema) {
        const type = req.headers.get("content-type") ?? "";
        if (!type.toLowerCase().startsWith("application/json")) throw new AppError("UNSUPPORTED_MEDIA_TYPE", "Send the request body as JSON.");
        const limit = opts.bodyLimit ?? DEFAULT_BODY_LIMIT;
        if (Number(req.headers.get("content-length") ?? 0) > limit) throw new AppError("PAYLOAD_TOO_LARGE", "The request body is too large.");
        const text = await req.text();
        if (Buffer.byteLength(text) > limit) throw new AppError("PAYLOAD_TOO_LARGE", "The request body is too large.");
        let json: unknown;
        try {
          json = JSON.parse(text);
        } catch {
          throw new AppError("BAD_REQUEST", "The request body is not valid JSON.");
        }
        return schema.parse(json);
      },
      query(schema) {
        return schema.parse(Object.fromEntries(url.searchParams));
      },
    };

    try {
      if (opts.csrf !== false) checkCsrf(req);
      await connectDb();
      const out = await handler(ctx);
      if (out instanceof RawResponse) {
        out.response.headers.set("x-request-id", requestId);
        return out.response;
      }
      const r: Result = isResult(out) ? out : { data: out ?? null };
      return Response.json(
        { success: true, data: r.data, meta: { requestId, ...r.meta } },
        { status: r.status ?? 200, headers: { "Cache-Control": opts.cacheControl ?? "private, no-store", "x-request-id": requestId, ...r.headers } },
      );
    } catch (e) {
      const err = toAppError(e);
      const fields = { requestId, method: req.method, path: url.pathname, status: err.status, code: err.code, ms: Date.now() - started };
      if (err.status >= 500) logger.error("request failed", { ...fields, ...errorFields(e) });
      else if (err.status === 401 || err.status === 403 || err.status === 429) logger.warn("request denied", fields);
      return Response.json(
        { success: false, error: { code: err.code, message: err.message, details: err.details }, meta: { requestId } },
        { status: err.status, headers: { "Cache-Control": "no-store", "x-request-id": requestId, ...err.headers } },
      );
    }
  };
}
