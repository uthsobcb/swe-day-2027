import { getTicketAdmin } from "@/server/modules/ticket/ticket.service";
import { requirePermission } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

export const GET = route<{ id: string }>(async (c) => {
  requirePermission(await c.actor(), "ticket.read");
  return getTicketAdmin(c.params.id);
});
