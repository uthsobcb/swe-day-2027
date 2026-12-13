import { withTransaction } from "@/server/database/transaction";
import { loadRegistrationFor } from "@/server/modules/registration/access";
import { cancelRegistration } from "@/server/modules/registration/registration.service";
import { optionalReasonSchema } from "@/server/modules/registration/registration.schemas";
import { route } from "@/server/utils/response";

/** The owner cancels their own registration. */
export const POST = route<{ id: string }>(async (c) => {
  const { actor } = await loadRegistrationFor(await c.actor(), c.params.id, { ownerOnly: true });
  const { reason } = await c.body(optionalReasonSchema);
  return withTransaction((s) => cancelRegistration(c.params.id, reason ?? "Cancelled by participant", { userId: actor.userId, role: "participant", requestId: c.requestId }, s));
});
