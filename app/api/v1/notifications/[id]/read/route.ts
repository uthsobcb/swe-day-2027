import { markRead } from "@/server/modules/notification/notification.service";
import { requireAuth } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Marks one of the caller's notifications read. */
export const PATCH = route<{ id: string }>(async (c) => {
  await markRead(requireAuth(await c.actor()).userId, c.params.id);
  return { read: true };
});
