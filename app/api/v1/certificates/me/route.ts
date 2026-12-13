import { myCertificates } from "@/server/modules/certificate/certificate.service";
import { participantForUser } from "@/server/modules/participant/participant.service";
import { requireAuth } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** The caller's certificates in every status. */
export const GET = route(async (c) => myCertificates((await participantForUser(requireAuth(await c.actor()).userId))._id));
