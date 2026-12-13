import { publicAnnouncements } from "@/server/modules/notification/announcement.service";
import { route } from "@/server/utils/response";

/** Announcements for everyone. Targeted ones never appear here. */
export const GET = route(() => publicAnnouncements(), { cacheControl: "public, max-age=60" });
