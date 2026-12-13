import { getPublishedFormBySlug } from "@/server/modules/submission/submission.service";
import { requireAuth } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** The latest published form for a segment, or null. Drafts are only visible through /admin/forms. */
export const GET = route<{ slug: string }>(async (c) => {
  requireAuth(await c.actor());
  return getPublishedFormBySlug(c.params.slug);
});
