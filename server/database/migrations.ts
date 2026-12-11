import type mongoose from "mongoose";

/**
 * Ordered, append-only list of data migrations. Each runs once (tracked in the `migrations`
 * collection) and must be idempotent. Destructive steps must check `confirmDestructive`.
 */
export type Migration = { id: string; description: string; destructive?: boolean; up: (db: mongoose.mongo.Db) => Promise<void> };

// Empty until a schema change needs a data migration. Add entries at the end, never reorder.
export const migrations: Migration[] = [];
