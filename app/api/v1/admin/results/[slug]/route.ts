import { getResultsAdmin, updateResultSet } from "@/server/modules/judging/results.service";
import { resultRulesSchema } from "@/server/modules/judging/judging.schemas";
import { route } from "@/server/utils/response";

/** The live, unpublished calculation and the publication state. Staff only. */
export const GET = route<{ slug: string }>(async (c) => getResultsAdmin(await c.actor(), c.params.slug));

export const PATCH = route<{ slug: string }>(async (c) => {
  await updateResultSet(await c.actor(), c.params.slug, await c.body(resultRulesSchema), c.requestId);
  return getResultsAdmin(await c.actor(), c.params.slug);
});
