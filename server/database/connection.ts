import "server-only";
import mongoose from "mongoose";
import { env } from "@/server/config/env";
import { errorFields, logger } from "@/server/utils/logger";

// Survives Next.js dev hot reload so we never open a pool per request or per edit.
const g = globalThis as typeof globalThis & { __swePromise?: Promise<typeof mongoose> };

mongoose.set("strictQuery", true);

export function connectDb(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) return Promise.resolve(mongoose);
  if (!g.__swePromise) {
    const e = env();
    // Indexes are deployed deliberately (`npm run db:indexes`) in production.
    mongoose.set("autoIndex", e.NODE_ENV !== "production");
    g.__swePromise = mongoose
      .connect(e.MONGODB_URI, {
        dbName: e.MONGODB_DB_NAME,
        maxPoolSize: 20,
        minPoolSize: 0,
        serverSelectionTimeoutMS: 5_000,
        socketTimeoutMS: 30_000,
        maxIdleTimeMS: 60_000,
        retryWrites: true,
        // Critical workflows rely on majority-acknowledged writes in a replica set.
        writeConcern: { w: "majority" },
      })
      .catch((err) => {
        g.__swePromise = undefined; // let the next request retry instead of caching the failure
        logger.error("mongodb connection failed", errorFields(err));
        throw err;
      });
  }
  return g.__swePromise;
}

export async function pingDb(): Promise<boolean> {
  try {
    await connectDb();
    await mongoose.connection.db!.admin().ping();
    return true;
  } catch {
    return false;
  }
}
