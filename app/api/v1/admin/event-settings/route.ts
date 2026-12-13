import { eventSettingsAdmin, eventSettingsSchema, updateEventSettings } from "@/server/modules/event/event-settings.service";
import { invalidatePublicContent } from "@/server/modules/public/cached";
import { route } from "@/server/utils/response";

/** Registration rules and published event facts stored in the database. Requires audit.read. */
export const GET = route(async (c) => eventSettingsAdmin(await c.actor()));

/** Changes any subset of them. Requires settings.manage (super administrators). Audited. */
export const PATCH = route(async (c) => {
  const out = await updateEventSettings(await c.actor(), await c.body(eventSettingsSchema), c.requestId);
  invalidatePublicContent();
  return out;
});
