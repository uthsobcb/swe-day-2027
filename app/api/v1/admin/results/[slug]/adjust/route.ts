import { adjustScore } from "@/server/modules/judging/results.service";
import { adjustSchema } from "@/server/modules/judging/judging.schemas";
import { route } from "@/server/utils/response";

/** Adds a reasoned manual score adjustment; results go back to draft (result.approve). */
export const POST = route<{ slug: string }>(async (c) => {
  const { submissionId, delta, reason } = await c.body(adjustSchema);
  await adjustScore(await c.actor(), c.params.slug, submissionId, delta, reason, c.requestId);
  return { ok: true };
});
