import { activityKey, activitySchema, deleteActivity, saveActivity } from "@/server/modules/schedule/schedule.service";
import { invalidatePublicContent } from "@/server/modules/public/cached";
import { route } from "@/server/utils/response";

/** Creates (as a draft) or updates the activity with this key. Edits to published activities go live at once. */
export const PUT = route<{ key: string }>(async (c) => {
  const r = await saveActivity(await c.actor(), activityKey.parse(c.params.key), await c.body(activitySchema), c.requestId);
  if (r.live) invalidatePublicContent();
  return r;
});

export const DELETE = route<{ key: string }>(async (c) => {
  await deleteActivity(await c.actor(), activityKey.parse(c.params.key), c.requestId);
  invalidatePublicContent();
  return { deleted: true };
});
