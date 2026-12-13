import { saveEvaluation } from "@/server/modules/judging/judging.service";
import { evaluationSchema } from "@/server/modules/judging/judging.schemas";
import { route } from "@/server/utils/response";

/** Saves, fully validates and locks the evaluation. */
export const POST = route(async (c) => {
  const { submissionId, ...input } = await c.body(evaluationSchema);
  return saveEvaluation(await c.actor(), submissionId, input, { submit: true }, c.requestId);
});
