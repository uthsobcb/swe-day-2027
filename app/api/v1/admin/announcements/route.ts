import { createAnnouncement, listAnnouncementsAdmin } from "@/server/modules/notification/announcement.service";
import { announcementSchema } from "@/server/modules/notification/notification.schemas";
import { created, route } from "@/server/utils/response";

/** Announcements the caller manages (all, or their segments' for coordinators). */
export const GET = route(async (c) => listAnnouncementsAdmin(await c.actor()));
/** Creates a draft announcement (announcement.manage; coordinators only for their segments). */
export const POST = route(async (c) => created(await createAnnouncement(await c.actor(), await c.body(announcementSchema), c.requestId)));
