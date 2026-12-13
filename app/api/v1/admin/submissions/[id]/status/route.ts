import { setSubmissionStatus } from "@/server/modules/submission/submission.service";
import { reviewSchema } from "@/server/modules/submission/submission.schemas";
import { route } from "@/server/utils/response";

export const POST = route<{ id: string }>(async (c) => {
  const actor = await c.actor();
  const { status, reason } = await c.body(reviewSchema);
  await setSubmissionStatus(actor, c.params.id, status, reason, c.requestId);
  return { status };
});
