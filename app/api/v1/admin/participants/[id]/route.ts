import { getParticipantDetailAdmin } from "@/server/modules/registration/admin-registration.service";
import { requirePermission } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

export const GET = route<{ id: string }>(async (c) => {
  requirePermission(await c.actor(), "participant.read");
  return getParticipantDetailAdmin(c.params.id);
});
