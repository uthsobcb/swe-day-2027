import { requireAuth } from "@/server/security/authorization";
import { enforce, LIMITS } from "@/server/security/rate-limit";
import { changePasswordSchema } from "@/server/modules/auth/auth.schemas";
import { changePassword } from "@/server/modules/auth/auth.service";
import { route } from "@/server/utils/response";

/** Ends every session, including this one: the client should send the user to sign in again. */
export const POST = route(async (c) => {
  const actor = requireAuth(await c.actor());
  await enforce(LIMITS.passwordChange, actor.userId);
  const { currentPassword, newPassword } = await c.body(changePasswordSchema);
  await changePassword(actor.userId, currentPassword, newPassword, c.requestId);
  return { passwordChanged: true, signInRequired: true };
});
