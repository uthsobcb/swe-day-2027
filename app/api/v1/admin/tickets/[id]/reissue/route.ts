import { requiredReasonSchema } from "@/server/modules/registration/registration.schemas";
import { applyTicketAction } from "@/server/modules/ticket/ticket.service";
import { requirePermission } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Issues a new QR credential; the old one stops working. Check-in history and entitlements are kept. */
export const POST = route<{ id: string }>(async (c) => {
  const actor = requirePermission(await c.actor(), "ticket.issue");
  const { reason } = await c.body(requiredReasonSchema);
  return applyTicketAction(c.params.id, "reissue", reason, { userId: actor.userId, role: actor.roles[0] ?? "staff", requestId: c.requestId });
});
