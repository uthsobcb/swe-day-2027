import { flagTeam } from "@/server/modules/team/team.service";
import { flagSchema } from "@/server/modules/team/team.schemas";
import { route } from "@/server/utils/response";

/** Flags a team for organizer attention with a reason (team.manage for that segment). */
export const POST = route<{ id: string }>(async (c) => {
  const actor = await c.actor();
  const { reason } = await c.body(flagSchema);
  await flagTeam(actor, c.params.id, reason, c.requestId);
  return { flagged: true };
});
