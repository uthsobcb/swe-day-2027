import { searchForCheckIn } from "@/server/modules/check-in/check-in.service";
import { requireActiveAccount } from "@/server/security/authorization";
import { route } from "@/server/utils/response";
import { enforce, LIMITS } from "@/server/security/rate-limit";

/** Manual lookup by name or reference at the caller's checkpoints (?q=). Rate limited per staff account. */
export const GET = route(async (c) => {
  const actor = requireActiveAccount(await c.actor());
  await enforce(LIMITS.checkInSearch, actor.userId);
  return searchForCheckIn(actor, c.url.searchParams.get("q") ?? "");
});
