import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

/** Statuses organizers may set; "disbanded" only comes from the leader disbanding. */
export const STAFF_TEAM_STATUSES = ["forming", "complete", "approved", "correctionRequested", "locked"] as const;
export const TEAM_STATUSES = [...STAFF_TEAM_STATUSES, "disbanded"] as const;

const schema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "EventSettings", required: true },
    segmentId: { type: Schema.Types.ObjectId, ref: "Segment", required: true },
    teamReference: { type: String, required: true },
    name: { type: String, required: true, maxlength: 60 },
    /** Lowercased name while the team is active; null once disbanded so the name can be reused. */
    nameKey: { type: String, default: null },
    description: { type: String, default: "", maxlength: 500 },
    leaderParticipantId: { type: Schema.Types.ObjectId, ref: "Participant", required: true },
    /**
     * Bounded by the segment's maximum team size. SegmentRegistration.teamId is the source of truth
     * for "one team per segment"; this list is kept in step in the same transaction.
     */
    members: {
      type: [{ participantId: { type: Schema.Types.ObjectId, ref: "Participant", required: true }, role: { type: String, enum: ["leader", "member"], required: true }, joinedAt: { type: Date, required: true }, _id: false }],
      default: [],
    },
    /** Shared with teammates to join. A label-like capability: only members see it; null once disbanded. */
    joinCode: { type: String, default: null },
    status: { type: String, enum: TEAM_STATUSES, default: "forming" },
    statusHistory: { type: [{ at: Date, by: String, from: String, to: String, reason: String, _id: false }], default: [] },
    /** Staff-only note that something needs a look. Never returned to participants. */
    flag: { type: new Schema({ reason: { type: String, required: true, maxlength: 500 }, by: String, at: Date }, { _id: false }), default: null },
  },
  base,
);
schema.index({ teamReference: 1 }, { unique: true });
schema.index({ segmentId: 1, nameKey: 1 }, { unique: true, partialFilterExpression: { nameKey: { $type: "string" } } });
schema.index({ joinCode: 1 }, { unique: true, partialFilterExpression: { joinCode: { $type: "string" } } });
schema.index({ "members.participantId": 1 });
schema.index({ segmentId: 1, status: 1 });
schema.index({ leaderParticipantId: 1 });

export const Team = defineModel("Team", schema);
