import { participantCaller, requireTeamMembership, teamDto, updateTeam } from "@/server/modules/team/team.service";
import { updateTeamSchema } from "@/server/modules/team/team.schemas";
import { can, requireActiveAccount } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

export const GET = route<{ id: string }>(async (c) => {
  const { actor, team, participantId } = await requireTeamMembership(await c.actor(), c.params.id);
  return teamDto(team, { viewerParticipantId: participantId, staff: can(actor, "submission.read", { segmentId: String(team.segmentId) }) });
});

/** Leader renames or re-describes the team. */
export const PATCH = route<{ id: string }>(async (c) => {
  const actor = requireActiveAccount(await c.actor());
  const { team, participantId } = await requireTeamMembership(actor, c.params.id, { leader: true });
  await updateTeam(team, await c.body(updateTeamSchema), (await participantCaller(actor, c.requestId)).ref);
  return teamDto((await requireTeamMembership(actor, c.params.id)).team, { viewerParticipantId: participantId });
});
