import { publishForm } from "@/server/modules/submission/submission.service";
import { route } from "@/server/utils/response";

export const POST = route<{ slug: string }>(async (c) => publishForm(await c.actor(), c.params.slug, c.requestId));
