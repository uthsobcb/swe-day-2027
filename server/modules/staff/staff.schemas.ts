import { z } from "zod";
import { PERMISSIONS, STAFF_ROLES } from "@/server/config/permissions";

const refs = z.array(z.string().trim().min(1).max(60)).max(50).default([]);
const grantFields = {
  role: z.enum(STAFF_ROLES),
  /** Segment or checkpoint ids or slugs, for scoped roles. */
  segments: refs,
  checkpoints: refs,
  /** Extra permissions on top of the role. Subject to the same escalation checks. */
  permissions: z.array(z.enum(PERMISSIONS)).max(PERMISSIONS.length).default([]),
  expiresAt: z.iso.datetime({ offset: true }).nullable().default(null).refine((d) => !d || new Date(d) > new Date(), "Choose a future date."),
};

export const grantSchema = z.strictObject({ ...grantFields, replace: z.boolean().default(false) });
export type GrantInput = z.infer<typeof grantSchema>;

export const inviteSchema = z.strictObject({ ...grantFields, name: z.string().trim().min(2).max(120), email: z.email().max(254) });
export type InviteInput = z.infer<typeof inviteSchema>;

export const revokeSchema = z.strictObject({ reason: z.string().trim().min(3).max(500) });
