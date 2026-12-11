import { enforce, LIMITS } from "@/server/security/rate-limit";
import { clientIp } from "@/server/security/request";
import { emailSchema } from "@/server/modules/auth/auth.schemas";
import { requestPasswordReset } from "@/server/modules/auth/auth.service";
import { normalizeEmail } from "@/server/models/user.model";
import { accepted, route } from "@/server/utils/response";

/** Same 202 whether or not the account exists. */
export const POST = route(async (c) => {
  await enforce(LIMITS.recoveryIp, clientIp(c.req));
  const { email } = await c.body(emailSchema);
  await enforce(LIMITS.recoveryAccount, normalizeEmail(email));
  await requestPasswordReset(email);
  return accepted();
});
