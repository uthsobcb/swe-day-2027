import { publishForm } from "@/server/modules/submission/submission.service";
import { route } from "@/server/utils/response";

/** Publishes the form draft as a new immutable version (segment.update for that segment). */
export const POST = route<{ slug: string }>(async (c) => publishForm(await c.actor(), c.params.slug, c.requestId));
