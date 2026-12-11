/**
 * Deliberate index deployment (production runs with autoIndex off).
 * Creates missing indexes only; never drops anything. Usage: npm run db:indexes
 */
import mongoose from "mongoose";
import * as models from "@/server/models";
import { connectDb } from "@/server/database/connection";

async function main() {
  await connectDb();
  for (const m of Object.values(models)) {
    await m.createCollection().catch(() => undefined); // transactions cannot create collections implicitly
    await m.createIndexes();
    console.log(`indexes ok: ${m.collection.collectionName}`);
  }
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
