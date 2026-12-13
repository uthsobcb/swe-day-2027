import { assignJudges } from "@/server/modules/judging/judging.service";
import { assignSchema } from "@/server/modules/judging/judging.schemas";
import { route } from "@/server/utils/response";

/** Assigns every judge to every submission, all or nothing. */
export const POST = route(async (c) => assignJudges(await c.actor(), await c.body(assignSchema), c.requestId));
