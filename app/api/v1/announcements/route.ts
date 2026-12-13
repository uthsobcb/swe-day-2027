import { announcementsFor } from "@/server/modules/notification/announcement.service";
import { requireAuth } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Published announcements whose audience includes the caller. */
export const GET = route(async (c) => announcementsFor(requireAuth(await c.actor()).userId));
