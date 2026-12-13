import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

export const TSHIRT_SIZES = ["XS", "S", "M", "L", "XL", "XXL"] as const;

const schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    participantReference: { type: String, required: true, unique: true },
    fullName: { type: String, required: true, trim: true, maxlength: 120 },
    studentId: { type: String, trim: true, maxlength: 40, default: "" },
    university: { type: String, required: true, trim: true, maxlength: 160 },
    /** Lower-cased university, used to scope student-ID uniqueness per institution. */
    universityKey: { type: String, required: true },
    department: { type: String, trim: true, maxlength: 120, default: "" },
    batch: { type: String, trim: true, maxlength: 20, default: "" },
    phone: { type: String, trim: true, maxlength: 20, default: "" },
    /** Validated against EventSettings.participantCategories at the API layer. */
    participantCategory: { type: String, required: true, maxlength: 40 },
    avatarAttachmentId: { type: Schema.Types.ObjectId, ref: "Attachment", default: null },
    tShirtSize: { type: String, enum: [...TSHIRT_SIZES, null], default: null },
    dietaryPreference: { type: String, maxlength: 200, default: "" },
    accessibilityRequirements: { type: String, maxlength: 500, default: "" },
    /** Staff-only notes, never returned to the participant (excluded unless selected). Capped at 200. */
    staffNotes: { type: [{ at: Date, by: { type: Schema.Types.ObjectId, ref: "User" }, text: { type: String, maxlength: 1000 }, _id: false }], default: [], select: false },
    /** Schedule activity keys the participant starred. Bounded by the schedule's size. */
    favoriteActivityKeys: { type: [{ type: String, maxlength: 60 }], default: [] },
    profileStatus: { type: String, enum: ["incomplete", "complete", "verified", "correctionRequested"], default: "complete" },
  },
  base,
);

schema.index(
  { universityKey: 1, studentId: 1 },
  { unique: true, partialFilterExpression: { studentId: { $gt: "" } }, name: "university_studentId_unique" },
);
schema.index({ fullName: "text", studentId: "text", participantReference: "text" }, { name: "participant_search" });

export const Participant = defineModel("Participant", schema);
