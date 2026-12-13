import { revokeRole } from "@/server/modules/staff/staff.service";
import { route } from "@/server/utils/response";

/** Revokes one role assignment (staff.manage). */
export const DELETE = route<{ id: string; assignmentId: string }>(async (c) => revokeRole(await c.actor(), c.params.id, c.params.assignmentId, c.url.searchParams.get("reason"), c.requestId));
