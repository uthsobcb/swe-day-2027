import { listStaff } from "@/server/modules/staff/staff.service";
import { route } from "@/server/utils/response";

export const GET = route(async (c) => listStaff(await c.actor()));
