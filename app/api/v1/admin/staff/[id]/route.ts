import { getStaff } from "@/server/modules/staff/staff.service";
import { route } from "@/server/utils/response";

/** One staff member with their role assignments (staff.manage). */
export const GET = route<{ id: string }>(async (c) => getStaff(await c.actor(), c.params.id));
