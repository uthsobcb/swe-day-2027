import { createTeam, myTeams, participantCaller, requireTeamMembership, teamDto } from "@/server/modules/team/team.service";
import { createTeamSchema } from "@/server/modules/team/team.schemas";
import { participantForUser } from "@/server/modules/participant/participant.service";
import { requireActiveAccount, requireAuth } from "@/server/security/authorization";
import { created, route } from "@/server/utils/response";

/** The caller's active teams and pending invitations. */
export const GET = route(async (c) => myTeams((await participantForUser(requireAuth(await c.actor()).userId))._id));

/** Creates a team in a team segment the caller is registered for; the caller becomes its leader. */
export const POST = route(async (c) => {
  const actor = requireActiveAccount(await c.actor());
  const { participantId, ref } = await participantCaller(actor, c.requestId);
  const id = await createTeam(participantId, await c.body(createTeamSchema), ref);
  const { team } = await requireTeamMembership(actor, String(id), { memberOnly: true });
  return created(await teamDto(team, { viewerParticipantId: participantId }));
});
