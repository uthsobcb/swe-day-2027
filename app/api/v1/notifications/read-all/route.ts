import { markAllRead } from "@/server/modules/notification/notification.service";
import { readAllSchema } from "@/server/modules/notification/notification.schemas";
import { requireAuth } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Marks all (or the given) unread notifications of the caller as read. */
export const POST = route(async (c) => markAllRead(requireAuth(await c.actor()).userId, (await c.body(readAllSchema)).ids));
