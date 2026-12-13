import { getAnnouncementAdmin, updateAnnouncement } from "@/server/modules/notification/announcement.service";
import { announcementSchema } from "@/server/modules/notification/notification.schemas";
import { route } from "@/server/utils/response";

export const GET = route<{ id: string }>(async (c) => getAnnouncementAdmin(await c.actor(), c.params.id));
export const PATCH = route<{ id: string }>(async (c) => updateAnnouncement(await c.actor(), c.params.id, await c.body(announcementSchema), c.requestId));
