import { judgeAssignments } from "@/server/modules/judging/judging.service";
import { route } from "@/server/utils/response";

/** The caller's assigned submissions (anonymous) and their own evaluations. */
export const GET = route(async (c) => judgeAssignments(await c.actor()));
