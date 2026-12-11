import mongoose from "mongoose";
import * as models from "@/server/models";
import { connectDb } from "@/server/database/connection";

/** Fresh database with every index in place (unique constraints are part of what we test). */
export async function resetDb() {
  await connectDb();
  await mongoose.connection.db!.dropDatabase();
  for (const m of Object.values(models)) {
    await m.createCollection();
    await m.createIndexes();
  }
}
