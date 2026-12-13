import { dashboard } from "@/server/modules/participant/participant.service";
import { requireAuth } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Everything the participant dashboard shows, from one request. */
export const GET = route(async (c) => dashboard(requireAuth(await c.actor()).userId));
