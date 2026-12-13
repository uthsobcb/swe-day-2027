import { participantCaller, removeMember, requireTeamMembership } from "@/server/modules/team/team.service";
import { requireActiveAccount } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Leader removes a member. */
export const DELETE = route<{ id: string; participantId: string }>(async (c) => {
  const actor = requireActiveAccount(await c.actor());
  const { team } = await requireTeamMembership(actor, c.params.id, { leader: true });
  await removeMember(team, c.params.participantId, (await participantCaller(actor, c.requestId)).ref);
  return { removed: true };
});
