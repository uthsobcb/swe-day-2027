import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

const schema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "EventSettings", required: true },
    /** Stable key shared with the frontend config (e.g. "ssk"). */
    key: { type: String, required: true, maxlength: 40 },
    name: { type: String, required: true, maxlength: 120 },
    shortName: { type: String, default: "" },
    description: { type: String, default: "" },
    locationDetails: { type: String, default: "" },
    capacity: { type: Number, default: null, min: 0 },
    status: { type: String, enum: ["active", "inactive"], default: "active" },
  },
  base,
);
schema.index({ eventId: 1, key: 1 }, { unique: true });

export const Venue = defineModel("Venue", schema);
