import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

const schema = new Schema(
  {
    judgeId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    segmentId: { type: Schema.Types.ObjectId, ref: "Segment", required: true },
    submissionId: { type: Schema.Types.ObjectId, ref: "Submission", required: true },
    /** The submission's version entry (1-based) the judge reviews: its last submitted copy at assignment time. */
    submissionVersion: { type: Number, required: true },
    assignedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    /** "removed" waives this judge's evaluation for results. */
    status: { type: String, enum: ["active", "removed"], default: "active" },
    evaluationDeadline: { type: Date, default: null },
    removedReason: { type: String, default: null },
  },
  base,
);
// One active assignment per judge and submission.
schema.index({ submissionId: 1, judgeId: 1 }, { unique: true, partialFilterExpression: { status: "active" } });
schema.index({ judgeId: 1, status: 1 });
schema.index({ segmentId: 1, status: 1 });

export const JudgeAssignment = defineModel("JudgeAssignment", schema);
