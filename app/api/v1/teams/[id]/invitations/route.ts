import { inviteMember, participantCaller, requireTeamMembership } from "@/server/modules/team/team.service";
import { inviteSchema } from "@/server/modules/team/team.schemas";
import { requireActiveAccount } from "@/server/security/authorization";
import { enforce, LIMITS } from "@/server/security/rate-limit";
import { created, route } from "@/server/utils/response";

/** Leader invites by email or participant reference. */
export const POST = route<{ id: string }>(async (c) => {
  const actor = requireActiveAccount(await c.actor());
  const { team, participantId } = await requireTeamMembership(actor, c.params.id, { leader: true });
  await enforce(LIMITS.teamInvite, actor.userId);
  const { query } = await c.body(inviteSchema);
  return created(await inviteMember(team, participantId!, query, (await participantCaller(actor, c.requestId)).ref));
});
