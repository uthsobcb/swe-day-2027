import { participantForUser } from "@/server/modules/participant/participant.service";
import { toggleFavorite } from "@/server/modules/schedule/schedule.service";
import { requireAuth } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Stars or unstars a published activity; returns the new list. */
export const POST = route<{ key: string }>(async (c) => toggleFavorite((await participantForUser(requireAuth(await c.actor()).userId))._id, c.params.key));
