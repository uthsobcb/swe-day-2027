import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

const score = { criterionId: { type: String, required: true }, awardedPoints: { type: Number, required: true, min: 0 }, feedback: { type: String, default: "", maxlength: 2000 }, _id: false };

const schema = new Schema(
  {
    judgeAssignmentId: { type: Schema.Types.ObjectId, ref: "JudgeAssignment", required: true },
    judgeId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    segmentId: { type: Schema.Types.ObjectId, ref: "Segment", required: true },
    submissionId: { type: Schema.Types.ObjectId, ref: "Submission", required: true },
    submissionVersion: { type: Number, required: true },
    rubricVersion: { type: Number, required: true },
    scores: { type: [score], default: [] },
    generalFeedback: { type: String, default: "", maxlength: 4000 },
    /** Server-calculated. Weighted percentage 0–100 and the raw point sum, both rounded to 2 decimals. */
    totalScore: { type: Number, default: null },
    rawScore: { type: Number, default: null },
    status: { type: String, enum: ["draft", "submitted", "reopened", "voided"], default: "draft" },
    revision: { type: Number, default: 1 },
    /** Each submitted revision, kept when an administrator reopens the evaluation. */
    revisions: {
      type: [{ revision: Number, submittedAt: Date, scores: [score], generalFeedback: String, totalScore: Number, rawScore: Number, reopenedAt: Date, reopenedBy: String, reason: String, _id: false }],
      default: [],
    },
    submittedAt: { type: Date, default: null },
  },
  base,
);
// One live evaluation per assignment; a voided one no longer blocks a fresh start.
schema.index({ judgeAssignmentId: 1 }, { unique: true, partialFilterExpression: { status: { $in: ["draft", "submitted", "reopened"] } } });
schema.index({ submissionId: 1, status: 1 });
schema.index({ judgeId: 1 });

export const Evaluation = defineModel("Evaluation", schema);
