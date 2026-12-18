import type mongoose from "mongoose";

/**
 * Ordered, append-only list of data migrations. Each runs once (tracked in the `migrations`
 * collection) and must be idempotent. Destructive steps must check `confirmDestructive`.
 */
export type Migration = { id: string; description: string; destructive?: boolean; up: (db: mongoose.mongo.Db) => Promise<void> };

// Add entries at the end, never reorder.
export const migrations: Migration[] = [
  {
    id: "2026-12-14-payment-per-segment",
    description: "payments: one per registration and segment (segment add-ons), replacing one per registration",
    async up(db) {
      // db:indexes creates { registrationId, segmentId } first; this drops the old unique index that blocks add-ons.
      const payments = db.collection("payments");
      if ((await payments.indexExists("registrationId_1").catch(() => false))) await payments.dropIndex("registrationId_1");
      await payments.updateMany({ segmentId: { $exists: false } }, { $set: { segmentId: null } });
    },
  },
  {
    id: "2026-12-18-cultural-free",
    description: "segments: Cultural Performance is included free (only where it still has the original 200 BDT fee)",
    async up(db) {
      await db.collection("segments").updateMany({ slug: "cultural-performance", feeMinorUnits: 20_000 }, { $set: { feeMinorUnits: 0 } });
    },
  },
  {
    id: "2026-12-18-planned-4000",
    description: "event: planned attendance is 4,000 (only where it is still the original 1,600)",
    async up(db) {
      await db.collection("eventsettings").updateMany({ planningCapacityReference: 1600 }, { $set: { planningCapacityReference: 4000 } });
    },
  },
];
