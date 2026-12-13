import { enforce, LIMITS } from "@/server/security/rate-limit";
import { clientIp } from "@/server/security/request";
import { tokenSchema } from "@/server/modules/auth/auth.schemas";
import { verifyEmail } from "@/server/modules/auth/auth.service";
import { route } from "@/server/utils/response";

/** Confirms the email address with a one-time token. Rate limited per IP. */
export const POST = route(async (c) => {
  await enforce(LIMITS.tokenRedeem, clientIp(c.req));
  const { token } = await c.body(tokenSchema);
  await verifyEmail(token);
  return { verified: true };
});
