import { audienceCount } from "@/server/modules/notification/announcement.service";
import { audienceQuery } from "@/server/modules/notification/notification.schemas";
import { route } from "@/server/utils/response";

/** How many people an announcement to this audience would reach now. */
export const GET = route(async (c) => {
  const { audience, segment } = c.query(audienceQuery);
  return { count: await audienceCount(await c.actor(), audience, segment ?? null) };
});
