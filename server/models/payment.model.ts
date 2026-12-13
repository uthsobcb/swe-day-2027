import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

/** Manual verification only. Online-provider states (initiated, failed, partial refunds) arrive with a provider. */
/** cancelled: an unpaid segment add-on whose segment was withdrawn. */
export const PAYMENT_STATUSES = ["pending", "verified", "rejected", "waived", "refunded", "cancelled"] as const;

const schema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "EventSettings", required: true },
    registrationId: { type: Schema.Types.ObjectId, ref: "Registration", required: true },
    /** null: the registration fee. Set: the fee for a segment added after the registration was submitted. */
    segmentId: { type: Schema.Types.ObjectId, ref: "Segment", default: null },
    participantId: { type: Schema.Types.ObjectId, ref: "Participant", required: true },
    paymentReference: { type: String, required: true },
    provider: { type: String, enum: ["manual"], default: "manual" },
    /** e.g. bank transfer or a mobile wallet, as the participant reports it. Never account numbers or PINs. */
    method: { type: String, default: "", maxlength: 40 },
    /** Server-calculated from the registration's fee snapshot; never from the browser. */
    amountMinorUnits: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "BDT" },
    /** The transfer's transaction ID, uppercased. Unique, so one transfer can't pay twice. */
    providerTransactionId: { type: String, default: null, maxlength: 40 },
    status: { type: String, enum: PAYMENT_STATUSES, default: "pending" },
    verifiedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    verifiedAt: { type: Date, default: null },
    rejectionReason: { type: String, default: null },
    refundedAmountMinorUnits: { type: Number, default: 0, min: 0 },
    statusHistory: { type: [{ at: Date, by: String, from: String, to: String, reason: String, _id: false }], default: [] },
  },
  base,
);
schema.index({ paymentReference: 1 }, { unique: true });
schema.index({ registrationId: 1, segmentId: 1 }, { unique: true });
schema.index({ providerTransactionId: 1 }, { unique: true, partialFilterExpression: { providerTransactionId: { $type: "string" } } });
schema.index({ eventId: 1, status: 1, createdAt: -1 });

export const Payment = defineModel("Payment", schema);
