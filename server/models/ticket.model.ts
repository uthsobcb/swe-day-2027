import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

export const TICKET_STATUSES = ["active", "suspended", "revoked", "expired"] as const;

/**
 * One ticket per registration. Reissuing rotates the credential on the same document, so check-in
 * history and entitlements (keyed by registration) survive. Only the SHA-256 of the current
 * credential is searchable; the token itself is kept AES-256-GCM encrypted so the owner can re-print it.
 */
const schema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "EventSettings", required: true },
    registrationId: { type: Schema.Types.ObjectId, ref: "Registration", required: true },
    participantId: { type: Schema.Types.ObjectId, ref: "Participant", required: true },
    ticketReference: { type: String, required: true },
    credentialHash: { type: String, required: true },
    credentialCiphertext: { type: String, required: true },
    credentialVersion: { type: Number, default: 1 },
    /** Hashes of rotated-out credentials, so an old print reads as REVOKED rather than unknown. */
    previousCredentialHashes: { type: [String], default: [] },
    status: { type: String, enum: TICKET_STATUSES, default: "active" },
    issuedAt: { type: Date, default: () => new Date() },
    expiresAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    revokedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    revocationReason: { type: String, default: null },
    statusHistory: {
      type: [{ _id: false, at: Date, by: { type: Schema.Types.ObjectId, default: null }, from: String, to: String, reason: { type: String, default: null } }],
      default: [],
    },
  },
  base,
);
schema.index({ registrationId: 1 }, { unique: true });
schema.index({ ticketReference: 1 }, { unique: true });
schema.index({ credentialHash: 1 }, { unique: true });
schema.index({ previousCredentialHashes: 1 });
schema.index({ participantId: 1 });
schema.index({ eventId: 1, status: 1, createdAt: -1 });

export const Ticket = defineModel("Ticket", schema);
