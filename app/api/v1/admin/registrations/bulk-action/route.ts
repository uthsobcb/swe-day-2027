import type { Permission } from "@/server/config/permissions";
import { bulkAction, type Action } from "@/server/modules/registration/admin-registration.service";
import { bulkActionSchema } from "@/server/modules/registration/registration.schemas";
import { requirePermission } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

const PERM: Record<Action, Permission> = { approve: "registration.approve", requestCorrection: "registration.approve", reject: "registration.reject", cancel: "registration.reject" };

/** Up to 100 records; each is checked and committed separately and reported individually. */
export const POST = route(async (c) => {
  const { ids, action, reason } = await c.body(bulkActionSchema);
  const actor = requirePermission(await c.actor(), PERM[action]);
  return bulkAction(ids, action, reason, { userId: actor.userId, role: actor.roles[0] ?? "staff", requestId: c.requestId });
});
