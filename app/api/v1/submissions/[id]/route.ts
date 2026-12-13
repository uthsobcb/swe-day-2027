import { loadSubmissionFor, submissionDto } from "@/server/modules/submission/submission.service";
import { route } from "@/server/utils/response";

export const GET = route<{ id: string }>(async (c) => {
  const { sub, staff } = await loadSubmissionFor(await c.actor(), c.params.id);
  return submissionDto(sub, { staff });
});
