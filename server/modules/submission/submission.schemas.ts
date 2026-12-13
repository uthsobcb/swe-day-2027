import { z } from "zod";
import { REVIEW_STATUSES } from "@/server/models/submission.model";

export const draftSchema = z.strictObject({
  segment: z.string().min(1).max(60),
  title: z.string().trim().max(200).optional(),
  // Shape is checked against the published form by the service.
  answers: z.record(z.string().max(64), z.unknown()).refine((a) => Object.keys(a).length <= 100, "Too many answers."),
});
export const reviewSchema = z.strictObject({ status: z.enum(REVIEW_STATUSES), reason: z.string().trim().max(1000).nullable().default(null) });
export const noteSchema = z.strictObject({ text: z.string().trim().min(1).max(2000) });
