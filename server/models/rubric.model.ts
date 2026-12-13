import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

const criterion = new Schema(
  {
    criterionId: { type: String, required: true },
    name: { type: String, required: true, maxlength: 120 },
    description: { type: String, default: "", maxlength: 1000 },
    maximumPoints: { type: Number, required: true, min: 1 },
    /** Percent of the weighted total. A published rubric's weights add up to 100. */
    weight: { type: Number, required: true, min: 0, max: 100 },
    scoringInstructions: { type: String, default: "", maxlength: 2000 },
    performanceLevels: { type: [{ label: String, points: Number, _id: false }], default: [] },
    feedbackRequired: { type: Boolean, default: false },
  },
  { _id: false, strict: "throw" },
);

/** One per segment, like SubmissionForm: the working copy plus immutable published snapshots. */
const schema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "EventSettings", required: true },
    segmentId: { type: Schema.Types.ObjectId, ref: "Segment", required: true },
    version: { type: Number, default: 1 },
    status: { type: String, enum: ["draft", "published"], default: "draft" },
    criteria: { type: [criterion], default: [] },
    /** Evaluations record which version they scored against. A handful per segment. */
    publishedVersions: { type: [{ version: Number, publishedAt: Date, publishedBy: String, criteria: [criterion], _id: false }], default: [] },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  base,
);
schema.index({ segmentId: 1 }, { unique: true });

export const Rubric = defineModel("Rubric", schema);
