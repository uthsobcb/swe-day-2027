import { myRegistrations, participantForUser } from "@/server/modules/participant/participant.service";
import { requireAuth } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** The caller's registration. */
export const GET = route(async (c) => {
  const actor = requireAuth(await c.actor());
  return myRegistrations((await participantForUser(actor.userId))._id);
});
