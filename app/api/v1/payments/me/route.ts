import { participantForUser } from "@/server/modules/participant/participant.service";
import { myPayments } from "@/server/modules/payment/payment.service";
import { requireAuth } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** The caller's payments. */
export const GET = route(async (c) => myPayments((await participantForUser(requireAuth(await c.actor()).userId))._id));
