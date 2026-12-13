import { applyAction } from "@/server/modules/registration/admin-registration.service";
import { optionalReasonSchema } from "@/server/modules/registration/registration.schemas";
import { requirePermission } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Approves (confirms) a pending registration and issues its ticket. */
export const POST = route<{ id: string }>(async (c) => {
  const actor = requirePermission(await c.actor(), "registration.approve");
  const { reason } = await c.body(optionalReasonSchema);
  return applyAction(c.params.id, "approve", reason, { userId: actor.userId, role: actor.roles[0] ?? "staff", requestId: c.requestId });
});
