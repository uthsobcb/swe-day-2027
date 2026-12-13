import { env } from "@/server/config/env";
import { pingDb } from "@/server/database/connection";
import { requirePermission } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Which integrations this deployment has configured: on/off flags only, never values. Requires audit.read. */
export const GET = route(async (c) => {
  requirePermission(await c.actor(), "audit.read");
  const e = env();
  return {
    database: await pingDb(),
    email: !!e.RESEND_API_KEY && !!e.EMAIL_FROM,
    googleSignIn: !!e.AUTH_GOOGLE_ID,
    onlinePayments: e.ENABLE_PAYMENTS && !!e.PAYMENT_PROVIDER && e.PAYMENT_PROVIDER !== "manual",
    fileUploads: e.ENABLE_FILE_UPLOADS,
    certificates: e.ENABLE_CERTIFICATES,
  };
});
