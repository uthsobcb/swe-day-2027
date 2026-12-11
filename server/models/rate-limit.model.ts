import { Schema } from "mongoose";
import { defineModel } from "./_define";

/** One document per (limiter, subject, window). Shared across instances; TTL removes old windows. */
const schema = new Schema(
  { _id: { type: String, required: true }, count: { type: Number, default: 0 }, expiresAt: { type: Date, required: true } },
  { versionKey: false, strict: "throw" },
);
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RateLimitBucket = defineModel("RateLimitBucket", schema);
