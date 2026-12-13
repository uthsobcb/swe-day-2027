import { setTeamStatus } from "@/server/modules/team/team.service";
import { teamStatusSchema } from "@/server/modules/team/team.schemas";
import { route } from "@/server/utils/response";

/** Sets a team's status (team.manage for that segment). */
export const POST = route<{ id: string }>(async (c) => {
  const actor = await c.actor();
  const { status, reason } = await c.body(teamStatusSchema);
  await setTeamStatus(actor, c.params.id, status, reason, c.requestId);
  return { status };
});
