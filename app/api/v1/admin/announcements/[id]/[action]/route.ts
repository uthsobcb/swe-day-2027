import { setAnnouncementStatus } from "@/server/modules/notification/announcement.service";
import { announcementActionSchema } from "@/server/modules/notification/notification.schemas";
import { notFound } from "@/server/utils/errors";
import { route } from "@/server/utils/response";

const ACTIONS = ["publish", "schedule", "unschedule", "archive"] as const;

/** POST /admin/announcements/:id/{publish|schedule|unschedule|archive}; schedule takes { at }. */
export const POST = route<{ id: string; action: string }>(async (c) => {
  const action = ACTIONS.find((a) => a === c.params.action);
  if (!action) throw notFound("Action");
  await setAnnouncementStatus(await c.actor(), c.params.id, action, (await c.body(announcementActionSchema)).at, c.requestId);
  return { ok: true };
});
