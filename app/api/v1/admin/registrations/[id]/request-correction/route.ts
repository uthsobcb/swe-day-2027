import { applyAction } from "@/server/modules/registration/admin-registration.service";
import { requiredReasonSchema } from "@/server/modules/registration/registration.schemas";
import { requirePermission } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Asks the participant to correct their registration. Body: { reason }. */
export const POST = route<{ id: string }>(async (c) => {
  const actor = requirePermission(await c.actor(), "registration.approve");
  const { reason } = await c.body(requiredReasonSchema);
  return applyAction(c.params.id, "requestCorrection", reason, { userId: actor.userId, role: actor.roles[0] ?? "staff", requestId: c.requestId });
});
