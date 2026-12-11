import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

/**
 * One successful scan. Keyed by registration (not ticket) so a reissued ticket cannot re-enter or
 * re-collect. `useNumber` is 1 for single-use checkpoints; the unique index makes a second
 * concurrent use impossible. Resource scans also record the entitlement and quantity consumed.
 */
const schema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "EventSettings", required: true },
    ticketId: { type: Schema.Types.ObjectId, ref: "Ticket", required: true },
    registrationId: { type: Schema.Types.ObjectId, ref: "Registration", required: true },
    participantId: { type: Schema.Types.ObjectId, ref: "Participant", required: true },
    checkpointId: { type: Schema.Types.ObjectId, ref: "Checkpoint", required: true },
    useNumber: { type: Number, required: true, min: 1 },
    entitlementId: { type: Schema.Types.ObjectId, ref: "Entitlement", default: null },
    quantity: { type: Number, default: 1 },
    credentialVersion: { type: Number, required: true },
    verifiedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    verifiedAt: { type: Date, default: () => new Date() },
    verificationMethod: { type: String, enum: ["qr", "manual"], required: true },
    idempotencyKey: { type: String, default: null },
    deviceReference: { type: String, default: null },
  },
  { ...base, timestamps: { createdAt: true, updatedAt: false } },
);
schema.index({ registrationId: 1, checkpointId: 1, useNumber: 1 }, { unique: true });
schema.index({ idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } });
schema.index({ checkpointId: 1, verifiedAt: -1 });
schema.index({ ticketId: 1 });
schema.index({ eventId: 1, verifiedAt: -1 });

export const CheckIn = defineModel("CheckIn", schema);
