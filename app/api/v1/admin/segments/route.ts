import { invalidatePublicContent } from "@/server/modules/public/cached";
import { createSegment, listSegmentsAdmin } from "@/server/modules/segment/segment-admin.service";
import { createSegmentSchema } from "@/server/modules/segment/segment.schemas";
import { requireActiveAccount } from "@/server/security/authorization";
import { created, route } from "@/server/utils/response";

/** Every segment the caller may configure, drafts and archived included. */
export const GET = route(async (c) => listSegmentsAdmin(requireActiveAccount(await c.actor())));

/** Creates an unpublished segment with registration and submissions closed. */
export const POST = route(async (c) => {
  const seg = await createSegment(await c.actor(), await c.body(createSegmentSchema), c.requestId);
  invalidatePublicContent();
  return created(seg);
});
