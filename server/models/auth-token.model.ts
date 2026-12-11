import { Schema } from "mongoose";
import { defineModel } from "./_define";

export const TOKEN_PURPOSES = ["emailVerification", "passwordReset", "staffInvite"] as const;
export type TokenPurpose = (typeof TOKEN_PURPOSES)[number];

/** Single-use, hashed, short-lived tokens. Disposable, so a TTL index deletes them after expiry. */
const schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    purpose: { type: String, enum: TOKEN_PURPOSES, required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, strict: "throw", versionKey: false },
);

schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
schema.index({ userId: 1, purpose: 1 });

export const AuthToken = defineModel("AuthToken", schema);
