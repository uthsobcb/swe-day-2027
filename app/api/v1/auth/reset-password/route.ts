import { enforce, LIMITS } from "@/server/security/rate-limit";
import { clientIp } from "@/server/security/request";
import { resetPasswordSchema } from "@/server/modules/auth/auth.schemas";
import { resetPassword } from "@/server/modules/auth/auth.service";
import { route } from "@/server/utils/response";

/** Sets a new password with a one-time reset token; signs out other sessions. Rate limited per IP. */
export const POST = route(async (c) => {
  await enforce(LIMITS.tokenRedeem, clientIp(c.req));
  const { token, password } = await c.body(resetPasswordSchema);
  await resetPassword(token, password, c.requestId);
  return { passwordChanged: true, signInRequired: true };
});
