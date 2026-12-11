import { Schema } from "mongoose";
import { PERMISSIONS, ROLES } from "@/server/config/permissions";
import { base, defineModel } from "./_define";

const schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    role: { type: String, enum: ROLES, required: true },
    /** null = applies to every event. */
    eventId: { type: Schema.Types.ObjectId, ref: "EventSettings", default: null },
    segmentIds: { type: [Schema.Types.ObjectId], default: [] },
    checkpointIds: { type: [Schema.Types.ObjectId], default: [] },
    /** Extra grants on top of the role's defaults. Granting is subject to escalation checks. */
    permissions: { type: [{ type: String, enum: PERMISSIONS }], default: [] },
    assignedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    expiresAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    revokedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  base,
);

schema.index({ userId: 1, revokedAt: 1 });
schema.index({ role: 1, revokedAt: 1 });

export const RoleAssignment = defineModel("RoleAssignment", schema);
