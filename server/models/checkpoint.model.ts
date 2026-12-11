import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

export const CHECKPOINT_TYPES = ["entry", "segment", "resource", "access"] as const;

/**
 * A place where tickets are scanned. `resource` checkpoints consume an Entitlement of `resourceType`;
 * `segment` checkpoints admit approved members of `segmentId`; the others admit any valid ticket.
 */
const schema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "EventSettings", required: true },
    name: { type: String, required: true },
    slug: { type: String, required: true },
    type: { type: String, enum: CHECKPOINT_TYPES, required: true },
    location: { type: String, default: "" },
    venueId: { type: Schema.Types.ObjectId, ref: "Venue", default: null },
    /** null on a segment checkpoint = any segment the participant is approved for. */
    segmentId: { type: Schema.Types.ObjectId, ref: "Segment", default: null },
    resourceType: { type: String, default: null },
    eligibilityRules: { categories: { type: [String], default: [] } },
    opensAt: { type: Date, default: null },
    closesAt: { type: Date, default: null },
    allowMultipleUses: { type: Boolean, default: false },
    /** Cap when multiple uses are allowed (null = unlimited). */
    maximumUses: { type: Number, default: null },
    status: { type: String, enum: ["active", "inactive"], default: "active" },
  },
  base,
);
schema.index({ eventId: 1, slug: 1 }, { unique: true });

export const Checkpoint = defineModel("Checkpoint", schema);
