import { loadSubmissionFor, saveDraft, submissionDto } from "@/server/modules/submission/submission.service";
import { draftSchema } from "@/server/modules/submission/submission.schemas";
import { participantCaller } from "@/server/modules/team/team.service";
import { requireActiveAccount } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Creates or updates the caller's draft for a segment (the team's, in team segments). */
export const POST = route(async (c) => {
  const actor = requireActiveAccount(await c.actor());
  const { participantId, ref } = await participantCaller(actor, c.requestId);
  const id = await saveDraft(participantId, await c.body(draftSchema), ref);
  return submissionDto((await loadSubmissionFor(actor, String(id), { ownerOnly: true })).sub);
}, { bodyLimit: 128 * 1024 });
