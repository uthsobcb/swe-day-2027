import { invalidatePublicContent } from "@/server/modules/public/cached";
import { duplicateSegment, updateSegment } from "@/server/modules/segment/segment-admin.service";
import { reasonSchema, type SegmentPatch } from "@/server/modules/segment/segment.schemas";
import { notFound } from "@/server/utils/errors";
import { created, route } from "@/server/utils/response";

const ACTIONS: Record<string, SegmentPatch> = {
  publish: { published: true },
  unpublish: { published: false },
  archive: { archived: true },
  restore: { archived: false },
  "registration/open": { registration: "open" },
  "registration/close": { registration: "closed" },
  "submissions/open": { submissions: "open" },
  "submissions/close": { submissions: "closed" },
};

/** POST /admin/segments/:id/{publish|unpublish|archive|restore|duplicate|registration/open|…}. Body: { reason }. */
export const POST = route<{ id: string; action: string[] }>(async (c) => {
  const action = c.params.action.join("/");
  if (action === "duplicate") return created(await duplicateSegment(await c.actor(), c.params.id, c.requestId));
  const patch = ACTIONS[action];
  if (!patch) throw notFound("Action");
  const { reason } = await c.body(reasonSchema);
  const seg = await updateSegment(await c.actor(), c.params.id, patch, reason, c.requestId);
  invalidatePublicContent();
  return seg;
});
