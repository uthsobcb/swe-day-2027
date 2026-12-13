import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

export const SUBMISSION_STATUSES = ["draft", "submitted", "resubmitted", "underReview", "changesRequested", "accepted", "evaluated", "rejected"] as const;
/** Staff review decisions. "evaluated" is set by judging (phase 6). */
export const REVIEW_STATUSES = ["underReview", "changesRequested", "accepted", "rejected"] as const;
/** Statuses in which the owners may still change their answers. */
export const EDITABLE = ["draft", "submitted", "resubmitted", "changesRequested"] as const;

const schema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "EventSettings", required: true },
    segmentId: { type: Schema.Types.ObjectId, ref: "Segment", required: true },
    submissionReference: { type: String, required: true },
    ownerType: { type: String, enum: ["team", "individual"], required: true },
    teamId: { type: Schema.Types.ObjectId, ref: "Team", default: null },
    participantId: { type: Schema.Types.ObjectId, ref: "Participant", default: null },
    title: { type: String, default: "", maxlength: 200 },
    formVersion: { type: Number, required: true },
    /** Validated against the form's published fields by the service before every write. */
    answers: { type: Schema.Types.Mixed, default: {} },
    status: { type: String, enum: SUBMISSION_STATUSES, default: "draft" },
    submittedAt: { type: Date, default: null },
    /** Consecutive drafts collapse into one entry, so this grows only with each submission. */
    versions: { type: [{ version: Number, kind: { type: String, enum: ["draft", "submitted"] }, savedAt: Date, by: String, formVersion: Number, answers: Schema.Types.Mixed, _id: false }], default: [] },
    statusHistory: { type: [{ at: Date, by: String, from: String, to: String, reason: String, _id: false }], default: [] },
    /** Staff only; never returned to participants. */
    internalNotes: { type: [{ at: Date, by: String, text: String, _id: false }], default: [] },
  },
  { ...base, minimize: false },
);
schema.index({ submissionReference: 1 }, { unique: true });
// One submission per team, or per participant for individual segments.
schema.index({ segmentId: 1, teamId: 1 }, { unique: true, partialFilterExpression: { ownerType: "team" } });
schema.index({ segmentId: 1, participantId: 1 }, { unique: true, partialFilterExpression: { ownerType: "individual" } });
schema.index({ segmentId: 1, status: 1 });

export const Submission = defineModel("Submission", schema);
