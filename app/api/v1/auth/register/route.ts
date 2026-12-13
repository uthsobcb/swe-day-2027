import { enforce, LIMITS } from "@/server/security/rate-limit";
import { clientIp } from "@/server/security/request";
import { registerSchema } from "@/server/modules/auth/auth.schemas";
import { registerAccount } from "@/server/modules/auth/auth.service";
import { created, route } from "@/server/utils/response";

/** Creates an account, participant profile and (optionally) a registration. Rate limited per IP. */
export const POST = route(async (c) => {
  await enforce(LIMITS.register, clientIp(c.req));
  const input = await c.body(registerSchema);
  return created(await registerAccount(input, c.requestId));
});
