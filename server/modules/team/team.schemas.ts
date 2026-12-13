import { z } from "zod";
import { STAFF_TEAM_STATUSES } from "@/server/models/team.model";

const name = z.string().trim().min(2).max(60);
const description = z.string().trim().max(500);

export const createTeamSchema = z.strictObject({ segment: z.string().min(1).max(60), name, description: description.default("") });
export const updateTeamSchema = z.strictObject({ name: name.optional(), description: description.optional() }).refine((v) => v.name !== undefined || v.description !== undefined, "Nothing to update.");
export const inviteSchema = z.strictObject({ query: z.string().trim().min(3).max(254) });
export const codeSchema = z.strictObject({ code: z.string().trim().min(4).max(20) });
export const respondSchema = z.strictObject({ accept: z.boolean() });
export const transferSchema = z.strictObject({ participantId: z.string().regex(/^[a-f\d]{24}$/i) });
export const teamStatusSchema = z.strictObject({ status: z.enum(STAFF_TEAM_STATUSES), reason: z.string().trim().max(500).nullable().default(null) });
export const flagSchema = z.strictObject({ reason: z.string().trim().min(3).max(500) });
