import mongoose, { type ClientSession } from "mongoose";

/**
 * Runs fn inside a MongoDB transaction (replica set required). The driver retries the whole
 * callback on transient errors, so fn must be safe to re-run: no side effects outside the
 * session (queue emails through the outbox instead).
 */
export function withTransaction<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
  return mongoose.connection.transaction(fn, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
}
