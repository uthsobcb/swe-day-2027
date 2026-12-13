import { getStaff } from "@/server/modules/staff/staff.service";
import { route } from "@/server/utils/response";

export const GET = route<{ id: string }>(async (c) => getStaff(await c.actor(), c.params.id));
