import { withTransaction } from "@/server/database/transaction";
import { participantForUser } from "@/server/modules/participant/participant.service";
import { registerForSegment } from "@/server/modules/registration/registration.service";
import { getPublishedSegment } from "@/server/modules/segment/segment.service";
import { requireAuth } from "@/server/security/authorization";
import { created, route } from "@/server/utils/response";

/** Path param accepts the segment slug or id. Eligibility, window and capacity are enforced server-side. */
export const POST = route<{ slug: string }>(async (c) => {
  const actor = requireAuth(await c.actor());
  const p = await participantForUser(actor.userId);
  const seg = await getPublishedSegment(c.params.slug);
  return created(await withTransaction((s) => registerForSegment(String(p._id), seg.slug, { userId: actor.userId, role: "participant", requestId: c.requestId }, s)));
});
