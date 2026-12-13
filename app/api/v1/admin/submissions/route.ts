import { listSubmissionsAdmin } from "@/server/modules/submission/submission.service";
import { requireActiveAccount } from "@/server/security/authorization";
import { route, withMeta } from "@/server/utils/response";

/** ?segment&status&q&page&pageSize&sort. Drafts are excluded unless status=draft. Scoped by submission.read. */
export const GET = route(async (c) => {
  const { rows, meta } = await listSubmissionsAdmin(requireActiveAccount(await c.actor()), c.url.searchParams);
  return withMeta(rows, meta);
});
