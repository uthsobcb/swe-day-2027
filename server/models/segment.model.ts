import { Schema } from "mongoose";
import { base, defineModel } from "./_define";

export const PARTICIPATION_TYPES = ["individual", "team", "both", "attendanceOnly"] as const;
export const SEGMENT_LIFECYCLE = ["draft", "upcoming", "registrationOpen", "registrationClosed", "active", "completed", "archived"] as const;

const schema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "EventSettings", required: true },
    name: { type: String, required: true, maxlength: 120 },
    slug: { type: String, required: true, match: /^[a-z0-9-]{2,60}$/ },
    shortName: { type: String, default: "" },
    shortDescription: { type: String, default: "", maxlength: 300 },
    description: { type: String, default: "", maxlength: 5000 },
    category: { type: String, required: true },
    accentColor: { type: String, default: "ink" },
    accentColor2: { type: String, default: null },
    illustration: { type: String, default: null },
    /** Frontend workspace layout (project, research, sports, …). */
    workflow: { type: String, default: "session" },
    /** null = not confirmed by organizers yet. */
    participationType: { type: String, enum: [...PARTICIPATION_TYPES, null], default: null },
    /** Declarative only: { categories?: string[] }. Empty = every participant category. */
    eligibilityRules: { categories: { type: [String], default: [] } },
    registrationRequired: { type: Boolean, default: true },
    /** Segment registrations stay pending until a coordinator approves them. */
    approvalRequired: { type: Boolean, default: false },
    /** Per-person fee in minor units, on top of the event registration fee. null = not configured (free). */
    feeMinorUnits: { type: Number, default: null, min: 0 },
    /** "approval": charged only once the coordinator selects the team (e.g. Project Showcase). */
    feeChargedOn: { type: String, enum: ["registration", "approval"], default: "registration" },
    registrationOpensAt: { type: Date, default: null },
    registrationClosesAt: { type: Date, default: null },
    participantCapacity: { type: Number, default: null, min: 0 },
    /** Seats held by pending/approved segment registrations. Changed only with conditional atomic updates. */
    reservedCount: { type: Number, default: 0, min: 0 },
    teamCapacity: { type: Number, default: null, min: 0 },
    minimumTeamSize: { type: Number, default: null, min: 1 },
    maximumTeamSize: { type: Number, default: null, min: 1 },
    teamRequired: { type: Boolean, default: null },
    submissionRequired: { type: Boolean, default: null },
    submissionOpensAt: { type: Date, default: null },
    submissionClosesAt: { type: Date, default: null },
    submissionsOpen: { type: Boolean, default: false },
    submissionFormId: { type: Schema.Types.ObjectId, ref: "SubmissionForm", default: null },
    rubricId: { type: Schema.Types.ObjectId, ref: "Rubric", default: null },
    venueIds: { type: [Schema.Types.ObjectId], ref: "Venue", default: [] },
    rules: { type: [String], default: null },
    resources: { type: [{ label: String, url: String }], default: [] },
    externalUrl: { type: String, default: null },
    publicationStatus: { type: String, enum: ["draft", "published"], default: "draft" },
    lifecycleStatus: { type: String, enum: SEGMENT_LIFECYCLE, default: "draft" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  base,
);
schema.index({ eventId: 1, slug: 1 }, { unique: true });
schema.index({ eventId: 1, publicationStatus: 1 });

export const Segment = defineModel("Segment", schema);
