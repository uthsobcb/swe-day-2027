import { setResultStatus } from "@/server/modules/judging/results.service";
import { resultStatusSchema } from "@/server/modules/judging/judging.schemas";
import { route } from "@/server/utils/response";

/** Approve (snapshots), publish (moves the published pointer), unpublish, or return to draft. */
export const POST = route<{ slug: string }>(async (c) => {
  const { status, reason } = await c.body(resultStatusSchema);
  await setResultStatus(await c.actor(), c.params.slug, status, reason, c.requestId);
  return { status };
});
