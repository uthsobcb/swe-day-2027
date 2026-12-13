import { getRubricAdmin, saveRubricDraft } from "@/server/modules/judging/judging.service";
import { rubricSchema } from "@/server/modules/judging/judging.schemas";
import { route } from "@/server/utils/response";

export const GET = route<{ slug: string }>(async (c) => getRubricAdmin(await c.actor(), c.params.slug));

/** Saves the working copy. Editing a published rubric starts the next version. */
export const PUT = route<{ slug: string }>(async (c) => saveRubricDraft(await c.actor(), c.params.slug, (await c.body(rubricSchema)).criteria, c.requestId), { bodyLimit: 128 * 1024 });
