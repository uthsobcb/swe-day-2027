import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

/**
 * What a registration may collect (lunch, T-shirt, kit…). Any resourceType works without a schema
 * change. consumedQuantity only moves through a conditional $inc capped at allocatedQuantity.
 * Each consumption is a CheckIn row at a resource checkpoint.
 */
const schema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "EventSettings", required: true },
    registrationId: { type: Schema.Types.ObjectId, ref: "Registration", required: true },
    resourceType: { type: String, required: true },
    resourceId: { type: String, default: null },
    allocatedQuantity: { type: Number, required: true, min: 0 },
    consumedQuantity: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ["active", "void"], default: "active" },
  },
  base,
);
schema.index({ registrationId: 1, resourceType: 1 }, { unique: true });
schema.index({ eventId: 1, resourceType: 1 });

export const Entitlement = defineModel("Entitlement", schema);
