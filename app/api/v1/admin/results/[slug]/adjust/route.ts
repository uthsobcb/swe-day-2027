import { adjustScore } from "@/server/modules/judging/results.service";
import { adjustSchema } from "@/server/modules/judging/judging.schemas";
import { route } from "@/server/utils/response";

export const POST = route<{ slug: string }>(async (c) => {
  const { submissionId, delta, reason } = await c.body(adjustSchema);
  await adjustScore(await c.actor(), c.params.slug, submissionId, delta, reason, c.requestId);
  return { ok: true };
});
