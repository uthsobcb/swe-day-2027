import { mySchedule, participantForUser } from "@/server/modules/participant/participant.service";
import { requireAuth } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Published activities of the caller's segments, with clashes flagged. */
export const GET = route(async (c) => mySchedule((await participantForUser(requireAuth(await c.actor()).userId))._id));
