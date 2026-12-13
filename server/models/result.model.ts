import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

/**
 * Per-segment scoring rules and the publication pointer. Participants and the public only ever see
 * the Result rows whose calculationVersion equals publishedVersion, so publishing is one atomic write.
 */
const setSchema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "EventSettings", required: true },
    segmentId: { type: Schema.Types.ObjectId, ref: "Segment", required: true },
    aggregation: { type: String, enum: ["mean", "weighted_mean", "sum"], default: "weighted_mean" },
    /** shared_rank: ties keep the same rank and are flagged. highest_max_criterion: the heaviest criterion's mean breaks them. */
    tieRule: { type: String, enum: ["shared_rank", "highest_max_criterion"], default: "shared_rank" },
    minimumEvaluations: { type: Number, default: 1, min: 1 },
    /** submissionId → award label. Bounded by the segment's submissions. */
    awards: { type: Schema.Types.Mixed, default: () => ({}) },
    adjustments: { type: [{ submissionId: Schema.Types.ObjectId, delta: Number, reason: String, by: String, at: Date, _id: false }], default: [] },
    feedbackReleased: { type: Boolean, default: false },
    status: { type: String, enum: ["draft", "approved", "published"], default: "draft" },
    /** Latest snapshot number; each approval writes a new one. */
    calculationVersion: { type: Number, default: 0 },
    approvedVersion: { type: Number, default: null },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    approvedAt: { type: Date, default: null },
    publishedVersion: { type: Number, default: null },
    publishedAt: { type: Date, default: null },
    statusHistory: { type: [{ at: Date, by: String, from: String, to: String, reason: String, _id: false }], default: [] },
  },
  base,
);
setSchema.index({ segmentId: 1 }, { unique: true });
export const ResultSet = defineModel("ResultSet", setSchema);

/** Immutable snapshot rows, one per submission per calculation. */
const schema = new Schema(
  {
    segmentId: { type: Schema.Types.ObjectId, ref: "Segment", required: true },
    calculationVersion: { type: Number, required: true },
    submissionId: { type: Schema.Types.ObjectId, ref: "Submission", required: true },
    teamId: { type: Schema.Types.ObjectId, ref: "Team", default: null },
    participantId: { type: Schema.Types.ObjectId, ref: "Participant", default: null },
    title: { type: String, default: "" },
    ownerName: { type: String, default: "" },
    aggregateScore: { type: Number, default: null },
    judgeCount: { type: Number, default: 0 },
    rank: { type: Number, default: null },
    tied: { type: Boolean, default: false },
    award: { type: String, default: null },
    /** Per-judge totals (judge names are not stored here) and the adjustment applied. */
    scoreBreakdown: { type: [{ total: Number, _id: false }], default: [] },
    adjustment: { type: Number, default: 0 },
    aggregationMethod: { type: String, required: true },
  },
  base,
);
schema.index({ segmentId: 1, calculationVersion: 1, submissionId: 1 }, { unique: true });
schema.index({ submissionId: 1, calculationVersion: 1 });
export const Result = defineModel("Result", schema);
