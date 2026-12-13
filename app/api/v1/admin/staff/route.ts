import { listStaff } from "@/server/modules/staff/staff.service";
import { route } from "@/server/utils/response";

/** Staff accounts and their role assignments (staff.manage). */
export const GET = route(async (c) => listStaff(await c.actor()));
