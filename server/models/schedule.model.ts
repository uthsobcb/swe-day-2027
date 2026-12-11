import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

/**
 * Times are kept as Asia/Dhaka wall-clock "HH:MM" (the preliminary rundown has no confirmed date).
 * startsAt/endsAt (UTC) are derived once EventSettings.eventDate is set.
 */
const schema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "EventSettings", required: true },
    key: { type: String, required: true, maxlength: 60 },
    segmentIds: { type: [Schema.Types.ObjectId], ref: "Segment", default: [] },
    title: { type: String, required: true, maxlength: 200 },
    description: { type: String, default: "" },
    venueIds: { type: [Schema.Types.ObjectId], ref: "Venue", default: [] },
    localStartTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
    localEndTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    timezone: { type: String, default: "Asia/Dhaka" },
    category: { type: String, required: true },
    coordinatorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    publicationStatus: { type: String, enum: ["draft", "published", "archived"], default: "draft" },
  },
  base,
);
schema.index({ eventId: 1, key: 1 }, { unique: true });
schema.index({ eventId: 1, publicationStatus: 1, localStartTime: 1 });

export const ScheduleActivity = defineModel("ScheduleActivity", schema);
