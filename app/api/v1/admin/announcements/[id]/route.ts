import { getAnnouncementAdmin, updateAnnouncement } from "@/server/modules/notification/announcement.service";
import { announcementSchema } from "@/server/modules/notification/notification.schemas";
import { route } from "@/server/utils/response";

/** One announcement, if the caller manages announcements for its audience. */
export const GET = route<{ id: string }>(async (c) => getAnnouncementAdmin(await c.actor(), c.params.id));
/** Edits an announcement. A published one keeps its audience. */
export const PATCH = route<{ id: string }>(async (c) => updateAnnouncement(await c.actor(), c.params.id, await c.body(announcementSchema), c.requestId));
