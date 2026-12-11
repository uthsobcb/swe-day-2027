import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

export const REGISTRATION_STATUSES = ["draft", "pending", "confirmed", "rejected", "cancelled"] as const;
export const ACTIVE_REGISTRATION_STATUSES = ["draft", "pending", "confirmed"] as const;
export const REGISTRATION_PAYMENT_STATUSES = ["notRequired", "pending", "verified", "waived", "rejected", "refunded"] as const;
export const VERIFICATION_STATUSES = ["pending", "verified", "correctionRequested"] as const;

const schema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "EventSettings", required: true },
    registrationReference: { type: String, required: true, unique: true },
    participantId: { type: Schema.Types.ObjectId, ref: "Participant", required: true },
    participantCategory: { type: String, required: true },
    registrationStatus: { type: String, enum: REGISTRATION_STATUSES, default: "draft" },
    paymentStatus: { type: String, enum: REGISTRATION_PAYMENT_STATUSES, default: "notRequired" },
    verificationStatus: { type: String, enum: VERIFICATION_STATUSES, default: "pending" },
    /** Fee at the time of submission; later fee changes never touch it. */
    feeSnapshot: { amountMinorUnits: { type: Number, default: 0, min: 0 }, rule: { type: String, default: "" } },
    currency: { type: String, default: "BDT" },
    /** Segments chosen while in draft; turned into SegmentRegistrations on submit. Bounded by segment count. */
    selectedSegmentIds: { type: [Schema.Types.ObjectId], ref: "Segment", default: [] },
    /** True while this registration holds an event-capacity seat. */
    holdsSeat: { type: Boolean, default: false },
    /** Pending registrations awaiting payment are released after this. */
    reservationExpiresAt: { type: Date, default: null },
    registeredAt: { type: Date, default: null },
    confirmedAt: { type: Date, default: null },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    rejectionReason: { type: String, default: null },
    correctionReason: { type: String, default: null },
    cancellationReason: { type: String, default: null },
    /** Bounded: one entry per state transition. Full detail lives in the audit log. */
    statusHistory: { type: [{ at: Date, by: String, from: String, to: String, reason: String, _id: false }], default: [] },
  },
  base,
);

// One active general registration per participant and event.
schema.index(
  { eventId: 1, participantId: 1 },
  { unique: true, partialFilterExpression: { registrationStatus: { $in: [...ACTIVE_REGISTRATION_STATUSES] } }, name: "one_active_registration" },
);
schema.index({ eventId: 1, registrationStatus: 1, registeredAt: -1 });
schema.index({ eventId: 1, paymentStatus: 1 });
schema.index({ participantId: 1 });
schema.index({ reservationExpiresAt: 1 }, { partialFilterExpression: { registrationStatus: "pending" } });

export const Registration = defineModel("Registration", schema);
