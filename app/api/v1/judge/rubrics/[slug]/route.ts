import { getRubricForJudge } from "@/server/modules/judging/judging.service";
import { route } from "@/server/utils/response";

export const GET = route<{ slug: string }>(async (c) => getRubricForJudge(await c.actor(), c.params.slug));
