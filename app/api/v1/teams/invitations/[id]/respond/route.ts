import { participantCaller, respondToInvitation } from "@/server/modules/team/team.service";
import { respondSchema } from "@/server/modules/team/team.schemas";
import { requireActiveAccount } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Accept or decline an invitation addressed to the caller (anyone else's is 404). */
export const POST = route<{ id: string }>(async (c) => {
  const { participantId, ref } = await participantCaller(requireActiveAccount(await c.actor()), c.requestId);
  const { accept } = await c.body(respondSchema);
  return { teamId: String(await respondToInvitation(participantId, c.params.id, accept, ref)) };
});
