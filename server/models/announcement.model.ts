import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

export const AUDIENCES = ["all", "segment", "team_leaders", "judges", "volunteers", "staff"] as const;

/** Plain text only (rendered as text, never HTML), so there is nothing to sanitize. */
const schema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "EventSettings", required: true },
    title: { type: String, required: true, maxlength: 160 },
    message: { type: String, required: true, maxlength: 5000 },
    priority: { type: String, enum: ["normal", "important", "urgent"], default: "normal" },
    audienceType: { type: String, enum: AUDIENCES, required: true },
    /** For audience "segment" (required) and, optionally, to narrow team_leaders and judges. */
    segmentId: { type: Schema.Types.ObjectId, ref: "Segment", default: null },
    pinned: { type: Boolean, default: false },
    publicationStatus: { type: String, enum: ["draft", "scheduled", "published", "archived"], default: "draft" },
    scheduledAt: { type: Date, default: null },
    publishedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
    /** Recipients notified at publication (a snapshot; later joiners still see it in the feed). */
    recipientCount: { type: Number, default: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  base,
);
schema.index({ eventId: 1, publicationStatus: 1, publishedAt: -1 });
schema.index({ publicationStatus: 1, scheduledAt: 1 });

export const Announcement = defineModel("Announcement", schema);
