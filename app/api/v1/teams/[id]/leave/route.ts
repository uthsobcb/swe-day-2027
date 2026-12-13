import { leaveTeam, participantCaller, requireTeamMembership } from "@/server/modules/team/team.service";
import { requireActiveAccount } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

export const POST = route<{ id: string }>(async (c) => {
  const actor = requireActiveAccount(await c.actor());
  const { team } = await requireTeamMembership(actor, c.params.id, { memberOnly: true });
  const { participantId, ref } = await participantCaller(actor, c.requestId);
  await leaveTeam(team, participantId, ref);
  return { left: true };
});
