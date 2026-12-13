import { addRole } from "@/server/modules/staff/staff.service";
import { grantSchema } from "@/server/modules/staff/staff.schemas";
import { route } from "@/server/utils/response";

/** Grants a role; with replace: true, the person's other roles are revoked in the same transaction. */
export const POST = route<{ id: string }>(async (c) => addRole(await c.actor(), c.params.id, await c.body(grantSchema), c.requestId));
