import { participantCaller, requireTeamMembership, transferLeadership } from "@/server/modules/team/team.service";
import { transferSchema } from "@/server/modules/team/team.schemas";
import { requireActiveAccount } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** The leader hands leadership to another member. */
export const POST = route<{ id: string }>(async (c) => {
  const actor = requireActiveAccount(await c.actor());
  const { team } = await requireTeamMembership(actor, c.params.id, { leader: true });
  await transferLeadership(team, (await c.body(transferSchema)).participantId, (await participantCaller(actor, c.requestId)).ref);
  return { transferred: true };
});
