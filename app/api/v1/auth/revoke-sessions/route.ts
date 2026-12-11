import { requireAuth } from "@/server/security/authorization";
import { revokeSessions } from "@/server/modules/auth/auth.service";
import { route } from "@/server/utils/response";

/** Signs the caller out on every device. */
export const POST = route(async (c) => {
  const actor = requireAuth(await c.actor());
  await revokeSessions(actor.userId, actor.userId, c.requestId);
  return { revoked: true, signInRequired: true };
});
