import { mySegments, participantForUser } from "@/server/modules/participant/participant.service";
import { requireAuth } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** The caller's segment registrations. */
export const GET = route(async (c) => mySegments((await participantForUser(requireAuth(await c.actor()).userId))._id));
