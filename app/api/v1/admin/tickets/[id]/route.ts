import { getTicketAdmin } from "@/server/modules/ticket/ticket.service";
import { requirePermission } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** One ticket with its status history and check-ins. Never the credential. */
export const GET = route<{ id: string }>(async (c) => {
  requirePermission(await c.actor(), "ticket.read");
  return getTicketAdmin(c.params.id);
});
