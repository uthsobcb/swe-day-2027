import { loadSubmissionFor, submissionDto, submit } from "@/server/modules/submission/submission.service";
import { participantCaller } from "@/server/modules/team/team.service";
import { requireActiveAccount } from "@/server/security/authorization";
import { route } from "@/server/utils/response";
import { enforce, LIMITS } from "@/server/security/rate-limit";

/** Final submission of the caller's current answers. Idempotent against double clicks (one version per change). Rate limited per account. */
export const POST = route<{ id: string }>(async (c) => {
  const actor = requireActiveAccount(await c.actor());
  await enforce(LIMITS.submissionFinalize, actor.userId);
  const { sub } = await loadSubmissionFor(actor, c.params.id, { ownerOnly: true });
  const { participantId, ref } = await participantCaller(actor, c.requestId);
  await submit(sub, participantId, ref);
  return submissionDto((await loadSubmissionFor(actor, c.params.id, { ownerOnly: true })).sub);
});
