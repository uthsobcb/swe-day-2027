import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

const schema = new Schema(
  {
    teamId: { type: Schema.Types.ObjectId, ref: "Team", required: true },
    participantId: { type: Schema.Types.ObjectId, ref: "Participant", required: true },
    invitedBy: { type: Schema.Types.ObjectId, ref: "Participant", required: true },
    status: { type: String, enum: ["pending", "accepted", "declined", "revoked"], default: "pending" },
    respondedAt: { type: Date, default: null },
  },
  base,
);
// One open invitation per person per team.
schema.index({ teamId: 1, participantId: 1 }, { unique: true, partialFilterExpression: { status: "pending" } });
schema.index({ participantId: 1, status: 1 });

export const TeamInvitation = defineModel("TeamInvitation", schema);
