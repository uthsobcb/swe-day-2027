import { withTransaction } from "@/server/database/transaction";
import { loadRegistrationFor } from "@/server/modules/registration/access";
import { submitRegistration } from "@/server/modules/registration/registration.service";
import { route } from "@/server/utils/response";

/** Submits a draft, or resubmits after organizers requested a correction. */
export const POST = route<{ id: string }>(async (c) => {
  const { actor } = await loadRegistrationFor(await c.actor(), c.params.id, { ownerOnly: true });
  return withTransaction((s) => submitRegistration(c.params.id, { userId: actor.userId, role: "participant", requestId: c.requestId }, s));
});
