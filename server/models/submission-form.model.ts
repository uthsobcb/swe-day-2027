import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

export const FIELD_TYPES = [
  "short_text", "long_text", "rich_text", "number", "email", "url", "select", "radio", "checkboxes", "date",
  "file", "image", "video_url", "repo_url", "files", "heading", "instructions", "acknowledgement",
] as const;

const field = new Schema(
  {
    id: { type: String, required: true },
    type: { type: String, enum: FIELD_TYPES, required: true },
    label: { type: String, required: true },
    description: String,
    placeholder: String,
    required: { type: Boolean, default: false },
    options: { type: [String], default: undefined },
    accept: { type: [String], default: undefined },
    maxSizeMB: Number,
    showIf: { type: { fieldId: String, equals: String, _id: false }, default: undefined },
  },
  { _id: false, strict: "throw" },
);

const schema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "EventSettings", required: true },
    segmentId: { type: Schema.Types.ObjectId, ref: "Segment", required: true },
    /** The version being edited (draft) or last published. Bumped when a published form is edited. */
    version: { type: Number, default: 1 },
    status: { type: String, enum: ["draft", "published"], default: "draft" },
    fields: { type: [field], default: [] },
    /** Immutable snapshots; submissions record which version they answered. A handful per segment. */
    publishedVersions: { type: [{ version: Number, publishedAt: Date, publishedBy: String, fields: [field], _id: false }], default: [] },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  base,
);
schema.index({ segmentId: 1 }, { unique: true });

export const SubmissionForm = defineModel("SubmissionForm", schema);
