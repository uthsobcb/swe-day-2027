import mongoose, { type ClientSession } from "mongoose";

/**
 * Runs fn inside a MongoDB transaction (replica set required). The driver retries the whole
 * callback on transient errors, so fn must be safe to re-run: no side effects outside the
 * session (queue emails through the outbox instead).
 *
 * Uses the driver's withTransaction, not mongoose's connection.transaction(): on abort the latter
 * "resets" documents it tracked, which throws on subdocuments under strict: "throw" and hides the
 * real error. Nothing here reuses documents after a failed transaction, so no reset is needed.
 */
export async function withTransaction<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(() => fn(session), { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
  } finally {
    await session.endSession();
  }
}
