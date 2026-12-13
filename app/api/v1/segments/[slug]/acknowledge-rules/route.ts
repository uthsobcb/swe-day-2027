import { acknowledgeRules } from "@/server/modules/submission/submission.service";
import { participantCaller } from "@/server/modules/team/team.service";
import { requireActiveAccount } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

export const POST = route<{ slug: string }>(async (c) => {
  const { participantId, ref } = await participantCaller(requireActiveAccount(await c.actor()), c.requestId);
  return acknowledgeRules(participantId, c.params.slug, ref);
});
