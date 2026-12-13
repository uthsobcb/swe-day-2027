import { getFormForStaff, saveFormDraft } from "@/server/modules/submission/submission.service";
import { formDraftSchema } from "@/server/modules/submission/submission.rules";
import { route } from "@/server/utils/response";

/** The editable form (draft or last published) plus every published snapshot. Needs segment.update for the segment. */
export const GET = route<{ slug: string }>(async (c) => getFormForStaff(await c.actor(), c.params.slug));

export const PUT = route<{ slug: string }>(async (c) => {
  const actor = await c.actor();
  const { fields } = await c.body(formDraftSchema);
  return saveFormDraft(actor, c.params.slug, fields, c.requestId);
}, { bodyLimit: 256 * 1024 });
