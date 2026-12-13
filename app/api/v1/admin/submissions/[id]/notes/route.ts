import { addSubmissionNote } from "@/server/modules/submission/submission.service";
import { noteSchema } from "@/server/modules/submission/submission.schemas";
import { created, route } from "@/server/utils/response";

/** Internal staff note. Never shown to participants. */
export const POST = route<{ id: string }>(async (c) => {
  const actor = await c.actor();
  await addSubmissionNote(actor, c.params.id, (await c.body(noteSchema)).text, c.requestId);
  return created({ added: true });
});
