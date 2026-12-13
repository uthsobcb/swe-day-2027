import { createAnnouncement, listAnnouncementsAdmin } from "@/server/modules/notification/announcement.service";
import { announcementSchema } from "@/server/modules/notification/notification.schemas";
import { created, route } from "@/server/utils/response";

export const GET = route(async (c) => listAnnouncementsAdmin(await c.actor()));
export const POST = route(async (c) => created(await createAnnouncement(await c.actor(), await c.body(announcementSchema), c.requestId)));
