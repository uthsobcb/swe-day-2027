import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

export const NOTIFICATION_TYPES = [
  "registration", "payment", "ticket", "team_invite", "team", "submission", "schedule", "results", "certificate", "announcement", "evaluation",
] as const;

/** One row per recipient. `dedupeKey` makes fan-out idempotent when a job or transaction retries. */
const schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    priority: { type: String, enum: ["normal", "important", "urgent"], default: "normal" },
    title: { type: String, required: true, maxlength: 200 },
    message: { type: String, default: "", maxlength: 2000 },
    resourceType: { type: String, default: null },
    resourceId: { type: String, default: null },
    /** Same-origin portal path only, e.g. /portal/results. */
    actionUrl: { type: String, default: null, match: /^\/[^/]/ },
    dedupeKey: { type: String, required: true },
    readAt: { type: Date, default: null },
  },
  { ...base, timestamps: { createdAt: true, updatedAt: false } },
);
schema.index({ userId: 1, dedupeKey: 1 }, { unique: true });
schema.index({ userId: 1, createdAt: -1 });
schema.index({ userId: 1, readAt: 1 });

export const Notification = defineModel("Notification", schema);
