import type { ClientSession } from "mongoose";
import { Outbox } from "@/server/models/outbox.model";
import { sendEmail } from "@/server/integrations/email/provider";
import { templates, type TemplateName } from "@/server/integrations/email/templates";
import { errorFields, logger } from "@/server/utils/logger";

type Handlers = { "email.send": { to: string; template: TemplateName; vars: Record<string, string> } };
export type OutboxEvent = keyof Handlers;

const handlers: { [K in OutboxEvent]: (payload: Handlers[K], idempotencyKey: string) => Promise<void> } = {
  "email.send": async (p, key) => {
    const t = (templates[p.template] as (v: Record<string, string>) => { subject: string; html: string; text: string })(p.vars);
    await sendEmail({ to: p.to, ...t, idempotencyKey: key });
  },
};

/**
 * Queue a side effect in the same transaction as the change that caused it. A duplicate
 * idempotencyKey is ignored, so retried requests never send twice.
 */
export async function enqueue<K extends OutboxEvent>(eventType: K, payload: Handlers[K], idempotencyKey: string, session?: ClientSession) {
  await Outbox.updateOne(
    { idempotencyKey },
    { $setOnInsert: { eventType, payload, idempotencyKey, status: "pending", nextAttemptAt: new Date() } },
    { upsert: true, session },
  );
}

const LEASE_MS = 60_000;
const backoffMs = (attempt: number) => Math.min(60 * 60_000, 30_000 * 2 ** (attempt - 1));

/** Claims and runs up to `limit` due jobs. Safe to run concurrently: each job is leased atomically. */
export async function processOutbox(limit = 25): Promise<{ processed: number; failed: number }> {
  let processed = 0;
  let failed = 0;
  for (let i = 0; i < limit; i++) {
    const now = new Date();
    const job = await Outbox.findOneAndUpdate(
      {
        nextAttemptAt: { $lte: now },
        $or: [{ status: "pending" }, { status: "processing", lockedUntil: { $lt: now } }],
      },
      { $set: { status: "processing", lockedUntil: new Date(now.getTime() + LEASE_MS) }, $inc: { attempts: 1 } },
      { sort: { nextAttemptAt: 1 }, returnDocument: "after" },
    ).lean();
    if (!job) break;
    try {
      const h = handlers[job.eventType as OutboxEvent];
      if (!h) throw new Error(`No handler for ${job.eventType}`);
      await h(job.payload as never, job.idempotencyKey);
      // Payloads can contain one-time links: scrub them once delivered.
      await Outbox.updateOne({ _id: job._id }, { $set: { status: "processed", processedAt: new Date(), lockedUntil: null, payload: { scrubbed: true }, lastError: null } });
      processed++;
    } catch (e) {
      failed++;
      const dead = job.attempts >= job.maxAttempts;
      logger.error("outbox job failed", { jobId: String(job._id), eventType: job.eventType, attempts: job.attempts, dead, ...errorFields(e) });
      await Outbox.updateOne(
        { _id: job._id },
        { $set: { status: dead ? "dead" : "pending", lockedUntil: null, lastError: String((e as Error).message).slice(0, 500), nextAttemptAt: new Date(Date.now() + backoffMs(job.attempts)) } },
      );
    }
  }
  return { processed, failed };
}
