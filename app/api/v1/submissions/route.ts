import { mySubmissions } from "@/server/modules/submission/submission.service";
import { participantForUser } from "@/server/modules/participant/participant.service";
import { requireAuth } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** One row per registered segment with a published form: the caller's (or their team's) submission, or null. */
export const GET = route(async (c) => mySubmissions((await participantForUser(requireAuth(await c.actor()).userId))._id));
