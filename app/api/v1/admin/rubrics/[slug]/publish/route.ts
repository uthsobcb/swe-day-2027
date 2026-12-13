import { publishRubric } from "@/server/modules/judging/judging.service";
import { route } from "@/server/utils/response";

/** Publishes the rubric draft; weights must total 100 (segment.update for that segment). */
export const POST = route<{ slug: string }>(async (c) => publishRubric(await c.actor(), c.params.slug, c.requestId));
