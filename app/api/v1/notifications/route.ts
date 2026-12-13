import { listNotifications } from "@/server/modules/notification/notification.service";
import { listQuery } from "@/server/modules/notification/notification.schemas";
import { requireAuth } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** The caller's notifications, newest first. ?before=<id> pages back; ?unread=true filters. */
export const GET = route(async (c) => {
  const { limit, before, unread } = c.query(listQuery);
  return listNotifications(requireAuth(await c.actor()).userId, { limit, before, unread: unread === "true" });
});
