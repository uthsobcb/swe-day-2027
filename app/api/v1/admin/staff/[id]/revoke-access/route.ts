import { revokeAccess } from "@/server/modules/staff/staff.service";
import { revokeSchema } from "@/server/modules/staff/staff.schemas";
import { route } from "@/server/utils/response";

/** Revokes every role and signs the user out everywhere (staff.manage; never the last super admin). */
export const POST = route<{ id: string }>(async (c) => {
  await revokeAccess(await c.actor(), c.params.id, (await c.body(revokeSchema)).reason, c.requestId);
  return { revoked: true };
});
