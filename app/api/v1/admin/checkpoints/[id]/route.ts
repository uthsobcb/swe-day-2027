import { updateCheckpoint } from "@/server/modules/check-in/checkpoint-admin.service";
import { checkpointUpdateSchema } from "@/server/modules/check-in/check-in.schemas";
import { requirePermission } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Updates a checkpoint's name, window or eligibility. */
export const PATCH = route<{ id: string }>(async (c) => {
  const actor = requirePermission(await c.actor(), "checkpoint.manage");
  return updateCheckpoint(c.params.id, await c.body(checkpointUpdateSchema), { userId: actor.userId, role: actor.roles[0] ?? "staff", requestId: c.requestId });
});
