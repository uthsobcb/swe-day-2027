import { participantForUser } from "@/server/modules/participant/participant.service";
import { getMyTicket } from "@/server/modules/ticket/ticket.service";
import { requireAuth } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** null until the registration is confirmed. Contains the QR payload: private, never cached. */
export const GET = route(async (c) => {
  const p = await participantForUser(requireAuth(await c.actor()).userId);
  return getMyTicket(String(p._id));
});
