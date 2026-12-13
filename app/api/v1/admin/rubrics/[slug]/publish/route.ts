import { publishRubric } from "@/server/modules/judging/judging.service";
import { route } from "@/server/utils/response";

export const POST = route<{ slug: string }>(async (c) => publishRubric(await c.actor(), c.params.slug, c.requestId));
