import { createCheckpoint, listCheckpointsAdmin } from "@/server/modules/check-in/checkpoint-admin.service";
import { checkpointCreateSchema } from "@/server/modules/check-in/check-in.schemas";
import { requirePermission } from "@/server/security/authorization";
import { created, route } from "@/server/utils/response";

/** Every checkpoint of the event. */
export const GET = route(async (c) => {
  requirePermission(await c.actor(), "checkpoint.manage");
  return listCheckpointsAdmin();
});

/** Creates a checkpoint. */
export const POST = route(async (c) => {
  const actor = requirePermission(await c.actor(), "checkpoint.manage");
  return created(await createCheckpoint(await c.body(checkpointCreateSchema), { userId: actor.userId, role: actor.roles[0] ?? "staff", requestId: c.requestId }));
});
