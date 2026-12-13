import { listJudges } from "@/server/modules/judging/judging.service";
import { route } from "@/server/utils/response";

/** Judges in the segments the caller assigns for, with assigned and completed counts. */
export const GET = route(async (c) => listJudges(await c.actor()));
