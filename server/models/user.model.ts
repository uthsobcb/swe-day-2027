import { Schema } from "mongoose";
import { ROLES } from "@/server/config/permissions";
import { base, defineModel } from "./_define";

export const ACCOUNT_STATUSES = ["active", "pendingVerification", "suspended", "disabled"] as const;

const schema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, trim: true, maxlength: 254 },
    normalizedEmail: { type: String, required: true, unique: true },
    // Absent for accounts that have not set a password yet (passwordless activation, staff invite).
    passwordHash: { type: String, select: false },
    emailVerifiedAt: { type: Date, default: null },
    /** Profile picture from Google, refreshed at each Google sign-in. Only https://*.googleusercontent.com. */
    imageUrl: { type: String, default: null, maxlength: 500 },
    primaryRole: { type: String, enum: ROLES, default: "participant" },
    accountStatus: { type: String, enum: ACCOUNT_STATUSES, default: "pendingVerification", index: true },
    lastLoginAt: { type: Date, default: null },
    /** Bumped to invalidate every session of this user (password change, suspension, revoke). */
    sessionVersion: { type: Number, default: 0 },
  },
  {
    ...base,
    toJSON: { transform: (_d, r: Record<string, unknown>) => (delete r.passwordHash, r) },
  },
);

export const normalizeEmail = (e: string) => e.trim().toLowerCase();

export const User = defineModel("User", schema);
