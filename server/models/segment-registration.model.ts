import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

export const SEGMENT_REGISTRATION_STATUSES = ["pending", "approved", "rejected", "withdrawn", "disqualified"] as const;
export const SEAT_HOLDING = ["pending", "approved"] as const;

const schema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "EventSettings", required: true },
    participantId: { type: Schema.Types.ObjectId, ref: "Participant", required: true },
    registrationId: { type: Schema.Types.ObjectId, ref: "Registration", required: true },
    segmentId: { type: Schema.Types.ObjectId, ref: "Segment", required: true },
    participationType: { type: String, default: null },
    status: { type: String, enum: SEGMENT_REGISTRATION_STATUSES, default: "pending" },
    teamId: { type: Schema.Types.ObjectId, ref: "Team", default: null },
    rulesAcknowledgedAt: { type: Date, default: null },
    registeredAt: { type: Date, default: () => new Date() },
    approvedAt: { type: Date, default: null },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    withdrawalReason: { type: String, default: null },
  },
  base,
);
// A participant registers for a segment once; withdrawing and re-joining reuses the same record.
schema.index({ participantId: 1, segmentId: 1 }, { unique: true });
schema.index({ segmentId: 1, status: 1 });
schema.index({ registrationId: 1 });

export const SegmentRegistration = defineModel("SegmentRegistration", schema);
