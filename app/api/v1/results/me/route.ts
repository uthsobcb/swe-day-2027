import { myResults } from "@/server/modules/judging/results.service";
import { participantForUser } from "@/server/modules/participant/participant.service";
import { requireAuth } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Published results for the caller's submissions. Unpublished segments return published: false and nothing else. */
export const GET = route(async (c) => myResults((await participantForUser(requireAuth(await c.actor()).userId))._id));
