import { participantForUser } from "@/server/modules/participant/participant.service";
import { favorites } from "@/server/modules/schedule/schedule.service";
import { requireAuth } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Keys of the schedule activities the caller starred. */
export const GET = route(async (c) => favorites((await participantForUser(requireAuth(await c.actor()).userId))._id));
