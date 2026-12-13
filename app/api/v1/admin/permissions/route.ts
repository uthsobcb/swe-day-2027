import { permissionMatrix } from "@/server/modules/staff/staff.service";
import { requirePermission } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

export const GET = route(async (c) => {
  requirePermission(await c.actor(), "staff.manage");
  return permissionMatrix();
});
