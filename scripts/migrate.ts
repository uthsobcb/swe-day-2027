/**
 * Applies pending migrations in order and records each one.
 *   npm run db:migrate                 # skips destructive migrations
 *   npm run db:migrate -- --confirm-destructive
 */
import { parseArgs } from "node:util";
import mongoose from "mongoose";
import { connectDb } from "@/server/database/connection";
import { migrations } from "@/server/database/migrations";

async function main() {
  const { values } = parseArgs({ options: { "confirm-destructive": { type: "boolean", default: false } } });
  await connectDb();
  const db = mongoose.connection.db!;
  const done = new Set((await db.collection("migrations").find().toArray()).map((m) => m._id as unknown as string));
  for (const m of migrations) {
    if (done.has(m.id)) continue;
    if (m.destructive && !values["confirm-destructive"]) {
      console.log(`skipped (destructive, needs --confirm-destructive): ${m.id}`);
      break; // later migrations may depend on this one
    }
    console.log(`applying ${m.id}: ${m.description}`);
    await m.up(db);
    await db.collection<{ _id: string }>("migrations").insertOne({ _id: m.id, appliedAt: new Date() } as never);
  }
  console.log("migrations up to date");
  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error(e instanceof Error ? e.message : e);
  await mongoose.disconnect();
  process.exit(1);
});
