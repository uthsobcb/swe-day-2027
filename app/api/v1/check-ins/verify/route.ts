import { verify } from "@/server/modules/check-in/check-in.service";
import { verifySchema } from "@/server/modules/check-in/check-in.schemas";
import { requireActiveAccount } from "@/server/security/authorization";
import { route } from "@/server/utils/response";
import { enforce, LIMITS } from "@/server/security/rate-limit";

/** Preview only: always 200 with an explicit result code; nothing is recorded. */
export const POST = route(async (c) => {
  const actor = requireActiveAccount(await c.actor());
  await enforce(LIMITS.qrScan, actor.userId);
  return verify(actor, await c.body(verifySchema));
});
