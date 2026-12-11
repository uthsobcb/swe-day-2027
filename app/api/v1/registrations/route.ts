import { withTransaction } from "@/server/database/transaction";
import { participantForUser } from "@/server/modules/participant/participant.service";
import { createRegistration } from "@/server/modules/registration/registration.service";
import { createRegistrationSchema } from "@/server/modules/registration/registration.schemas";
import { requireAuth } from "@/server/security/authorization";
import { created, route } from "@/server/utils/response";

/** Fees, capacity and eligibility are decided here, never by the client. */
export const POST = route(async (c) => {
  const actor = requireAuth(await c.actor());
  const input = await c.body(createRegistrationSchema);
  const p = await participantForUser(actor.userId);
  const reg = await withTransaction((s) => createRegistration({ participantId: p._id, segmentSlugs: input.segments, submit: input.submit }, { userId: actor.userId, role: "participant", requestId: c.requestId }, s));
  return created(reg);
});
