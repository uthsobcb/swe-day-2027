import { applyAction } from "@/server/modules/registration/admin-registration.service";
import { requiredReasonSchema } from "@/server/modules/registration/registration.schemas";
import { requirePermission } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Rejects a pending registration. Body: { reason }. */
export const POST = route<{ id: string }>(async (c) => {
  const actor = requirePermission(await c.actor(), "registration.reject");
  const { reason } = await c.body(requiredReasonSchema);
  return applyAction(c.params.id, "reject", reason, { userId: actor.userId, role: actor.roles[0] ?? "staff", requestId: c.requestId });
});
