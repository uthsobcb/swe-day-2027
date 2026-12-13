import { disbandTeam, participantCaller, requireTeamMembership } from "@/server/modules/team/team.service";
import { requireActiveAccount } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** The leader disbands the team. */
export const POST = route<{ id: string }>(async (c) => {
  const actor = requireActiveAccount(await c.actor());
  const { team } = await requireTeamMembership(actor, c.params.id, { leader: true });
  await disbandTeam(team, (await participantCaller(actor, c.requestId)).ref);
  return { disbanded: true };
});
