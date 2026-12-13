import { z } from "zod";
import { rubricDraftSchema } from "./scoring";

const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const reason = z.string().trim().min(3).max(500);

export const rubricSchema = z.strictObject({ criteria: rubricDraftSchema });
export const assignSchema = z.strictObject({
  submissionIds: z.array(objectId).min(1).max(200),
  judgeIds: z.array(objectId).min(1).max(20),
  deadline: z.iso.datetime({ offset: true }).nullable().default(null),
});
export const evaluationSchema = z.strictObject({
  submissionId: objectId,
  scores: z.array(z.strictObject({ criterionId: z.string().max(40), awardedPoints: z.number(), feedback: z.string().trim().max(2000).default("") })).max(30),
  generalFeedback: z.string().trim().max(4000).default(""),
});
export const evaluationListQuery = z.object({ submissionId: objectId });
export const reasonSchema = z.strictObject({ reason });
export const resultRulesSchema = z.strictObject({
  aggregation: z.enum(["mean", "weighted_mean", "sum"]).optional(),
  tieRule: z.enum(["shared_rank", "highest_max_criterion"]).optional(),
  minimumEvaluations: z.number().int().min(1).max(20).optional(),
  awards: z.record(objectId, z.string().trim().max(60)).optional(),
  feedbackReleased: z.boolean().optional(),
});
export const adjustSchema = z.strictObject({ submissionId: objectId, delta: z.number().min(-100).max(100).refine((d) => d !== 0, "Enter a non-zero adjustment."), reason });
export const resultStatusSchema = z.strictObject({ status: z.enum(["draft", "approved", "published"]), reason: reason.nullable().default(null) });
