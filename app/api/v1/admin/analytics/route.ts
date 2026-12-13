import { adminAnalytics } from "@/server/modules/admin/analytics.service";
import { requirePermission } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Dashboard figures computed from live records. */
export const GET = route(async (c) => {
  requirePermission(await c.actor(), "registration.read");
  return adminAnalytics();
});
