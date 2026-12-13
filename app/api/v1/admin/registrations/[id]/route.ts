import { getRegistrationDetail } from "@/server/modules/registration/admin-registration.service";
import { requirePermission } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** One registration with participant, segments, payment, ticket and activity. */
export const GET = route<{ id: string }>(async (c) => {
  requirePermission(await c.actor(), "registration.read");
  return getRegistrationDetail(c.params.id);
});
