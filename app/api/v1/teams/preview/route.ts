import { previewByCode } from "@/server/modules/team/team.service";
import { requireAuth } from "@/server/security/authorization";
import { enforce, LIMITS } from "@/server/security/rate-limit";
import { route } from "@/server/utils/response";

/** ?code=JOIN-… Shows names only. Guesses are rate-limited per account. */
export const GET = route(async (c) => {
  const actor = requireAuth(await c.actor());
  await enforce(LIMITS.teamCode, actor.userId);
  return previewByCode(c.url.searchParams.get("code") ?? "");
});
