import { Schema } from "mongoose";
import { defineModel } from "./_define";

const schema = new Schema(
  {
    actorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    actorRole: { type: String, default: "system" },
    action: { type: String, required: true },
    resourceType: { type: String, required: true },
    resourceId: { type: String, default: null },
    previousState: { type: Schema.Types.Mixed, default: null },
    newState: { type: Schema.Types.Mixed, default: null },
    reason: { type: String, default: null, maxlength: 1000 },
    requestId: { type: String, default: null },
    timestamp: { type: Date, default: () => new Date() },
  },
  { strict: "throw", versionKey: false },
);

schema.index({ resourceType: 1, resourceId: 1, timestamp: -1 });
schema.index({ actorId: 1, timestamp: -1 });
schema.index({ timestamp: -1 });

// Append-only from the application's perspective.
const deny = () => {
  throw new Error("Audit records are append-only.");
};
for (const op of ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "findOneAndReplace", "deleteOne", "deleteMany", "findOneAndDelete"] as const) {
  schema.pre(op, deny);
}

export const AuditLog = defineModel("AuditLog", schema);
