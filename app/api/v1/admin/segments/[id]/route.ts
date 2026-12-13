import { invalidatePublicContent } from "@/server/modules/public/cached";
import { getSegmentAdmin, updateSegment } from "@/server/modules/segment/segment-admin.service";
import { updateSegmentSchema } from "@/server/modules/segment/segment.schemas";
import { route } from "@/server/utils/response";

export const GET = route<{ id: string }>(async (c) => getSegmentAdmin(await c.actor(), c.params.id));

/** Applies the fields that differ from the current state; see updateSegment for permissions. */
export const PATCH = route<{ id: string }>(async (c) => {
  const { patch, reason } = await c.body(updateSegmentSchema);
  const seg = await updateSegment(await c.actor(), c.params.id, patch, reason, c.requestId);
  invalidatePublicContent();
  return seg;
});
