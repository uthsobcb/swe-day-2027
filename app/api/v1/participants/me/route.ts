import { getMyProfile, updateMyProfile } from "@/server/modules/participant/participant.service";
import { participantProfileUpdate } from "@/server/modules/participant/participant.schemas";
import { requireAuth } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** The caller's participant profile. */
export const GET = route(async (c) => getMyProfile(requireAuth(await c.actor()).userId));

/** Updates the profile fields participants may change. */
export const PATCH = route(async (c) => {
  const actor = requireAuth(await c.actor());
  return updateMyProfile(actor.userId, await c.body(participantProfileUpdate), c.requestId);
});
