import { removeAssignment } from "@/server/modules/judging/judging.service";
import { reasonSchema } from "@/server/modules/judging/judging.schemas";
import { route } from "@/server/utils/response";

/** Removes (waives) a judge's assignment. ?reason= is required. */
export const DELETE = route<{ assignmentId: string }>(async (c) => {
  const { reason } = c.query(reasonSchema);
  await removeAssignment(await c.actor(), c.params.assignmentId, reason, c.requestId);
  return { removed: true };
});
