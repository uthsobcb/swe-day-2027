import { requiredReasonSchema } from "@/server/modules/registration/registration.schemas";
import { applyTicketAction } from "@/server/modules/ticket/ticket.service";
import { requirePermission } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Revokes a ticket permanently. Body: { reason }. */
export const POST = route<{ id: string }>(async (c) => {
  const actor = requirePermission(await c.actor(), "ticket.revoke");
  const { reason } = await c.body(requiredReasonSchema);
  return applyTicketAction(c.params.id, "revoke", reason, { userId: actor.userId, role: actor.roles[0] ?? "staff", requestId: c.requestId });
});
