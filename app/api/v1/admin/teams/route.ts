import { listTeamsAdmin } from "@/server/modules/team/team.service";
import { requireActiveAccount } from "@/server/security/authorization";
import { route, withMeta } from "@/server/utils/response";

/** ?segment&status&q&page&pageSize&sort. Scoped to the segments where the caller holds team.manage (none = empty list). */
export const GET = route(async (c) => {
  const { rows, meta } = await listTeamsAdmin(requireActiveAccount(await c.actor()), c.url.searchParams);
  return withMeta(rows, meta);
});
