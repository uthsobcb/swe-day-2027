import { withTransaction } from "@/server/database/transaction";
import { loadRegistrationFor } from "@/server/modules/registration/access";
import { updateDraft } from "@/server/modules/registration/registration.service";
import { updateRegistrationSchema } from "@/server/modules/registration/registration.schemas";
import { route } from "@/server/utils/response";

export const GET = route<{ id: string }>(async (c) => (await loadRegistrationFor(await c.actor(), c.params.id)).reg);

/** Drafts only, and only the segment selection. Status changes go through explicit actions. */
export const PATCH = route<{ id: string }>(async (c) => {
  const { actor } = await loadRegistrationFor(await c.actor(), c.params.id, { ownerOnly: true });
  const { segments } = await c.body(updateRegistrationSchema);
  return withTransaction((s) => updateDraft(c.params.id, segments, { userId: actor.userId, role: "participant", requestId: c.requestId }, s));
});
