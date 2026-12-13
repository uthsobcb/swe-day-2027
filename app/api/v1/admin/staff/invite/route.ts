import { inviteStaff } from "@/server/modules/staff/staff.service";
import { inviteSchema } from "@/server/modules/staff/staff.schemas";
import { created, route } from "@/server/utils/response";

/** New accounts get a one-time activation email; existing accounts just gain the role. */
export const POST = route(async (c) => created(await inviteStaff(await c.actor(), await c.body(inviteSchema), c.requestId)));
