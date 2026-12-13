import { requireAuth, permissionsOf } from "@/server/security/authorization";
import { getMe } from "@/server/modules/auth/auth.service";
import { route } from "@/server/utils/response";

/** The signed-in user, roles and effective permissions, or null. */
export const GET = route(async (c) => {
  const actor = requireAuth(await c.actor());
  const me = await getMe(actor.userId);
  return { ...me, roles: actor.roles, permissions: permissionsOf(actor) };
});
