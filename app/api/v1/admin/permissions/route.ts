import { permissionMatrix } from "@/server/modules/staff/staff.service";
import { requirePermission } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** The role and permission matrix. */
export const GET = route(async (c) => {
  requirePermission(await c.actor(), "staff.manage");
  return permissionMatrix();
});
