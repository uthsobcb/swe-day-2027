import { auditLogDetail } from "@/server/modules/admin/analytics.service";
import { requirePermission } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** One audit entry with its recorded before/after state (secrets redacted). */
export const GET = route<{ id: string }>(async (c) => {
  requirePermission(await c.actor(), "audit.read");
  return auditLogDetail(c.params.id);
});
