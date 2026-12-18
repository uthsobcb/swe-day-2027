import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

/**
 * Event-wide configuration. Every unconfirmed fact (date, fees, capacity) stays null/empty
 * until organizers set it; nothing here is invented.
 */
const schema = new Schema(
  {
    eventName: { type: String, required: true },
    eventSlug: { type: String, required: true, unique: true },
    eventYear: { type: Number, required: true },
    eventDate: { type: Date, default: null },
    timezone: { type: String, default: "Asia/Dhaka" },
    organizer: { type: String, required: true },
    description: { type: String, default: "" },
    participantCategories: { type: [String], default: ["student", "faculty", "alumni", "guest", "externalParticipant"] },
    registrationEnabled: { type: Boolean, default: false },
    registrationOpensAt: { type: Date, default: null },
    registrationClosesAt: { type: Date, default: null },
    /** Approved capacity. null until confirmed (the proposal's 1,600 is a planning reference only). */
    maximumParticipants: { type: Number, default: null },
    planningCapacityReference: { type: Number, default: null },
    /** Seats held by pending/confirmed registrations. Changed only with conditional atomic updates. */
    reservedCount: { type: Number, default: 0, min: 0 },
    /** Unpaid pending registrations release their seat after this many hours (null = never). */
    reservationHoldHours: { type: Number, default: 72 },
    /** { currency, byCategory: { [category]: amountMinorUnits } } – validated by the settings API. */
    feeConfiguration: { type: Schema.Types.Mixed, default: () => ({ currency: "BDT", byCategory: {} }) },
    paymentRequired: { type: Boolean, default: false },
    /** Where participants send money (manual verification). Set by finance staff; only active ones are shown. */
    paymentAccounts: {
      type: [{
        key: { type: String, required: true, maxlength: 40 },
        provider: { type: String, required: true, maxlength: 30 },
        accountType: { type: String, enum: ["personal", "merchant", "agent", "bank"], required: true },
        accountNumber: { type: String, required: true, maxlength: 40 },
        accountName: { type: String, default: "", maxlength: 80 },
        instructions: { type: String, default: "", maxlength: 500 },
        qrPayload: { type: String, default: "", maxlength: 600 },
        active: { type: Boolean, default: true },
        _id: false,
      }],
      default: [],
    },
    emailVerificationRequired: { type: Boolean, default: true },
    manualApprovalRequired: { type: Boolean, default: true },
    ticketConfiguration: { type: Schema.Types.Mixed, default: () => ({}) },
    certificateConfiguration: { type: Schema.Types.Mixed, default: () => ({}) },
    contactInformation: { type: Schema.Types.Mixed, default: () => ({}) },
    featureFlags: { type: Schema.Types.Mixed, default: () => ({}) },
  },
  base,
);

export const EventSettings = defineModel("EventSettings", schema);
