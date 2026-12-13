import { saveEvaluation } from "@/server/modules/judging/judging.service";
import { evaluationSchema } from "@/server/modules/judging/judging.schemas";
import { route } from "@/server/utils/response";

/** Saves the caller's draft evaluation for an assigned submission. Totals are computed on the server. */
export const POST = route(async (c) => {
  const { submissionId, ...input } = await c.body(evaluationSchema);
  return saveEvaluation(await c.actor(), submissionId, input, { submit: false }, c.requestId);
});
