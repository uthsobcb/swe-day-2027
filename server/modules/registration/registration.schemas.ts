import { z } from "zod";
import { ACTIONS } from "./admin-registration.service";

const slug = z.string().regex(/^[a-z0-9-]{2,60}$/);
const reason = z.string().trim().min(3).max(1000);

export const createRegistrationSchema = z.strictObject({ segments: z.array(slug).max(20), submit: z.boolean().default(true) });
export const updateRegistrationSchema = z.strictObject({ segments: z.array(slug).max(20) });
export const optionalReasonSchema = z.strictObject({ reason: reason.optional() });
export const requiredReasonSchema = z.strictObject({ reason });
export const bulkActionSchema = z.strictObject({
  ids: z.array(z.string().regex(/^[a-f\d]{24}$/i)).min(1).max(100),
  action: z.enum(ACTIONS),
  reason: reason.optional(),
});
