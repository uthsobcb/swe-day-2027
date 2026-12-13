import { withTransaction } from "@/server/database/transaction";
import { participantForUser } from "@/server/modules/participant/participant.service";
import { withdrawFromSegment } from "@/server/modules/registration/registration.service";
import { optionalReasonSchema } from "@/server/modules/registration/registration.schemas";
import { getPublishedSegment } from "@/server/modules/segment/segment.service";
import { requireAuth } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Withdraws the caller from a segment, releasing their seat. */
export const POST = route<{ slug: string }>(async (c) => {
  const actor = requireAuth(await c.actor());
  const { reason } = await c.body(optionalReasonSchema);
  const p = await participantForUser(actor.userId);
  const seg = await getPublishedSegment(c.params.slug);
  await withTransaction((s) => withdrawFromSegment(String(p._id), seg.slug, reason ?? null, { userId: actor.userId, role: "participant", requestId: c.requestId }, s));
  return { withdrawn: true };
});
