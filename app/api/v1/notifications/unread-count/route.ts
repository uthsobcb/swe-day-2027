import { unreadCount } from "@/server/modules/notification/notification.service";
import { requireAuth } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

export const GET = route(async (c) => ({ count: await unreadCount(requireAuth(await c.actor()).userId) }));
