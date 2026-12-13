import { setSubmissionStatus } from "@/server/modules/submission/submission.service";
import { reviewSchema } from "@/server/modules/submission/submission.schemas";
import { route } from "@/server/utils/response";

/** Review decision: underReview, changesRequested, accepted or rejected (submission.review for that segment). Reason required to send back or reject. */
export const POST = route<{ id: string }>(async (c) => {
  const actor = await c.actor();
  const { status, reason } = await c.body(reviewSchema);
  await setSubmissionStatus(actor, c.params.id, status, reason, c.requestId);
  return { status };
});
