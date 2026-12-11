import { Participant } from "@/server/models";
import { ticketStatusFor } from "@/server/modules/ticket/ticket.service";
import { can, requireAuth } from "@/server/security/authorization";
import { notFound } from "@/server/utils/errors";
import { route } from "@/server/utils/response";

/** Owner or ticket.read. Others get 404 so ticket ids cannot be probed. */
export const GET = route<{ id: string }>(async (c) => {
  const actor = requireAuth(await c.actor());
  const t = await ticketStatusFor(c.params.id);
  if (!can(actor, "ticket.read")) {
    const owner = await Participant.findById(t.participantId).select("userId").lean();
    if (String(owner?.userId) !== actor.userId) throw notFound("Ticket");
  }
  return { id: c.params.id, ticketReference: t.ticketReference, status: t.status, credentialVersion: t.credentialVersion };
});
