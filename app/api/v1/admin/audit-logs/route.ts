import { recentAuditLogs } from "@/server/modules/admin/analytics.service";
import { requirePermission } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Recent audit entries, newest first. */
export const GET = route(async (c) => {
  requirePermission(await c.actor(), "audit.read");
  const limit = Number(c.url.searchParams.get("limit") ?? 200);
  return recentAuditLogs(Number.isInteger(limit) ? limit : 200);
});
