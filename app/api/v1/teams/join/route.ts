import { joinByCode, participantCaller, requireTeamMembership, teamDto } from "@/server/modules/team/team.service";
import { codeSchema } from "@/server/modules/team/team.schemas";
import { requireActiveAccount } from "@/server/security/authorization";
import { enforce, LIMITS } from "@/server/security/rate-limit";
import { route } from "@/server/utils/response";

/** Joins a team by its join code. Rate limited per account. */
export const POST = route(async (c) => {
  const actor = requireActiveAccount(await c.actor());
  await enforce(LIMITS.teamCode, actor.userId);
  const { participantId, ref } = await participantCaller(actor, c.requestId);
  const id = await joinByCode(participantId, (await c.body(codeSchema)).code, ref);
  return teamDto((await requireTeamMembership(actor, String(id), { memberOnly: true })).team, { viewerParticipantId: participantId });
});
