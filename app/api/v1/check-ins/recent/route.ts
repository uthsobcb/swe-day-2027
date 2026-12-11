import { recentCheckIns } from "@/server/modules/check-in/check-in.service";
import { requireActiveAccount } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** ?checkpoint=<id|slug>&limit (max 200) */
export const GET = route(async (c) => {
  const limit = Number(c.url.searchParams.get("limit") ?? 50);
  return recentCheckIns(requireActiveAccount(await c.actor()), c.url.searchParams.get("checkpoint"), Number.isInteger(limit) && limit > 0 ? limit : 50);
});
