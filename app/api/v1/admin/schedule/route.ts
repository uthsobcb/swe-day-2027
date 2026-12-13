import { listScheduleAdmin } from "@/server/modules/schedule/schedule.service";
import { route } from "@/server/utils/response";

/** Every activity, drafts included. */
export const GET = route(async (c) => listScheduleAdmin(await c.actor()));
