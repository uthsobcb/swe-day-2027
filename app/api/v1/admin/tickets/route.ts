import { listTickets } from "@/server/modules/ticket/ticket.service";
import { requirePermission } from "@/server/security/authorization";
import { route, withMeta } from "@/server/utils/response";

/** ?status&q&page&pageSize&sort */
export const GET = route(async (c) => {
  requirePermission(await c.actor(), "ticket.read");
  const { rows, meta } = await listTickets(c.url.searchParams);
  return withMeta(rows, meta);
});
