import { getRubricForJudge } from "@/server/modules/judging/judging.service";
import { route } from "@/server/utils/response";

/** The published rubric, for a judge with an active assignment in that segment. */
export const GET = route<{ slug: string }>(async (c) => getRubricForJudge(await c.actor(), c.params.slug));
