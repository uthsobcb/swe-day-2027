import { confirm } from "@/server/modules/check-in/check-in.service";
import { confirmSchema } from "@/server/modules/check-in/check-in.schemas";
import { requireActiveAccount } from "@/server/security/authorization";
import { route } from "@/server/utils/response";
import { enforce, LIMITS } from "@/server/security/rate-limit";

/** Records the check-in or consumption. 409 with details[0].message = result code when not admitted. */
export const POST = route(async (c) => {
  const actor = requireActiveAccount(await c.actor());
  await enforce(LIMITS.qrScan, actor.userId);
  return confirm(actor, await c.body(confirmSchema));
});
