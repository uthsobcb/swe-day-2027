import { z } from "zod";

export const WORKFLOWS = ["project", "research", "showcase", "security-ctf", "security-bug", "sports", "cultural", "session"] as const;
const iso = z.iso.datetime({ offset: true }).nullable();
const ids = z.array(z.string().max(40)).max(50);

export const createSegmentSchema = z.strictObject({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,60}$/, "Use 2-60 lowercase letters, digits or hyphens."),
  name: z.string().trim().min(2).max(120),
  shortName: z.string().trim().max(40).default(""),
  category: z.string().regex(/^[a-z-]{2,30}$/),
  accentColor: z.string().regex(/^[a-z0-9]{2,20}$/).default("ink"),
  description: z.string().trim().max(5000).default(""),
  workflow: z.enum(WORKFLOWS).default("session"),
  teamBased: z.boolean().default(false),
  capacity: z.number().int().min(1).max(100_000).nullable().default(null),
});
export type CreateSegmentInput = z.infer<typeof createSegmentSchema>;

const windowState = z.enum(["notOpen", "open", "closed"]);
export const segmentPatchSchema = z.strictObject({
  published: z.boolean().optional(),
  archived: z.boolean().optional(),
  registration: windowState.optional(),
  submissions: windowState.optional(),
  capacity: z.number().int().min(1).max(100_000).nullable().optional(),
  registrationDeadline: iso.optional(),
  submissionDeadline: iso.optional(),
  externalUrl: z.url({ protocol: /^https$/ }).max(500).nullable().optional(),
  workflow: z.enum(WORKFLOWS).optional(),
  teamBased: z.boolean().optional(),
  teamMax: z.number().int().min(1).max(50).nullable().optional(),
  venueIds: ids.optional(),
  coordinatorIds: ids.optional(),
  judgeIds: ids.optional(),
});
export type SegmentPatch = z.infer<typeof segmentPatchSchema>;
export const updateSegmentSchema = z.strictObject({ patch: segmentPatchSchema, reason: z.string().trim().min(3).max(500).nullable().default(null) });
export const reasonSchema = z.strictObject({ reason: z.string().trim().min(3).max(500).nullable().default(null) });
