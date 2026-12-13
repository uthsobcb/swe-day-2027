import { RateLimitBucket } from "@/server/models/rate-limit.model";
import { AppError } from "@/server/utils/errors";

export type Limit = { name: string; max: number; windowSec: number };

/** Tuned for event traffic; volunteers scanning at a gate stay well under these. */
export const LIMITS = {
  loginIp: { name: "login-ip", max: 30, windowSec: 15 * 60 },
  loginAccount: { name: "login-acct", max: 10, windowSec: 15 * 60 },
  register: { name: "register", max: 10, windowSec: 60 * 60 },
  recoveryIp: { name: "recovery-ip", max: 10, windowSec: 60 * 60 },
  recoveryAccount: { name: "recovery-acct", max: 3, windowSec: 60 * 60 },
  tokenRedeem: { name: "token-redeem", max: 20, windowSec: 15 * 60 },
  passwordChange: { name: "pw-change", max: 5, windowSec: 15 * 60 },
  /** Join-code guesses (preview + join) per account. */
  teamCode: { name: "team-code", max: 20, windowSec: 15 * 60 },
  paymentEvidence: { name: "payment-evidence", max: 10, windowSec: 60 * 60 },
  /** Invitations look people up by email, so they are capped per account. */
  teamInvite: { name: "team-invite", max: 30, windowSec: 60 * 60 },
  /** Per staff account. One scan a second for 15 minutes is far above a real gate's pace. */
  qrScan: { name: "qr-scan", max: 900, windowSec: 15 * 60 },
  /** Manual lookups by name or reference, per staff account. */
  checkInSearch: { name: "checkin-search", max: 150, windowSec: 15 * 60 },
  submissionFinalize: { name: "submission-final", max: 20, windowSec: 60 * 60 },
  /** Public certificate verification, per IP. */
  certificateVerify: { name: "cert-verify", max: 60, windowSec: 15 * 60 },
} satisfies Record<string, Limit>;

/**
 * Fixed-window counter in MongoDB: one atomic upsert per hit, shared by every app instance.
 * ponytail: fixed window allows up to 2x max across a window boundary; switch to Redis sliding
 * window if that ever matters.
 */
export async function hit(limit: Limit, subject: string): Promise<{ ok: boolean; retryAfterSec: number }> {
  const now = Date.now();
  const windowStart = Math.floor(now / (limit.windowSec * 1000)) * limit.windowSec * 1000;
  const expiresAt = new Date(windowStart + limit.windowSec * 1000);
  const _id = `${limit.name}:${subject}:${windowStart}`;
  const doc = await upsertInc(_id, expiresAt);
  return { ok: doc.count <= limit.max, retryAfterSec: Math.max(1, Math.ceil((expiresAt.getTime() - now) / 1000)) };
}

async function upsertInc(_id: string, expiresAt: Date) {
  try {
    return (await RateLimitBucket.findOneAndUpdate({ _id }, { $inc: { count: 1 }, $setOnInsert: { expiresAt } }, { upsert: true, returnDocument: "after" }).lean())!;
  } catch (e) {
    // Two concurrent first hits can both try to insert; the loser just increments.
    if ((e as { code?: number }).code !== 11000) throw e;
    return (await RateLimitBucket.findOneAndUpdate({ _id }, { $inc: { count: 1 } }, { returnDocument: "after" }).lean())!;
  }
}

export async function enforce(limit: Limit, subject: string) {
  const r = await hit(limit, subject);
  if (!r.ok) {
    throw new AppError("RATE_LIMITED", "Too many attempts. Please wait and try again.", [], { "Retry-After": String(r.retryAfterSec) });
  }
}
