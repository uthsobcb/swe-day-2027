import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

export const CERTIFICATE_TYPES = ["participation", "competition", "achievement", "winner", "special"] as const;

/**
 * eligible → approved → issued, and any → revoked. The recipient's name and award are snapshotted when issued.
 * The verification token is stored as a hash (for lookup) and encrypted (so the owner can re-download).
 */
const schema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "EventSettings", required: true },
    participantId: { type: Schema.Types.ObjectId, ref: "Participant", required: true },
    segmentId: { type: Schema.Types.ObjectId, ref: "Segment", default: null },
    certificateReference: { type: String, required: true },
    certificateType: { type: String, enum: CERTIFICATE_TYPES, required: true },
    title: { type: String, required: true, maxlength: 160 },
    templateVersion: { type: Number, default: 1 },
    recipientNameSnapshot: { type: String, default: null },
    awardSnapshot: { type: String, default: null },
    verificationTokenHash: { type: String, default: null },
    verificationTokenCiphertext: { type: String, default: null, select: false },
    status: { type: String, enum: ["eligible", "approved", "issued", "revoked"], default: "eligible" },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    issuedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    issuedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    revokedReason: { type: String, default: null },
  },
  base,
);
schema.index({ certificateReference: 1 }, { unique: true });
// One certificate of a type per participant and segment: duplicates can't be issued.
schema.index({ participantId: 1, certificateType: 1, segmentId: 1 }, { unique: true });
schema.index({ verificationTokenHash: 1 }, { unique: true, partialFilterExpression: { verificationTokenHash: { $type: "string" } } });
schema.index({ eventId: 1, status: 1 });

export const Certificate = defineModel("Certificate", schema);
