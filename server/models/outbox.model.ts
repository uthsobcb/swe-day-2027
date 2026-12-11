import { Schema } from "mongoose";
import { defineModel } from "./_define";

export const OUTBOX_STATUSES = ["pending", "processing", "processed", "dead"] as const;

const schema = new Schema(
  {
    eventType: { type: String, required: true },
    payload: { type: Schema.Types.Mixed, required: true },
    idempotencyKey: { type: String, required: true, unique: true },
    status: { type: String, enum: OUTBOX_STATUSES, default: "pending" },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 8 },
    nextAttemptAt: { type: Date, default: () => new Date() },
    lockedUntil: { type: Date, default: null },
    processedAt: { type: Date, default: null },
    lastError: { type: String, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, strict: "throw", versionKey: false },
);

schema.index({ status: 1, nextAttemptAt: 1 });

export const Outbox = defineModel("Outbox", schema);
