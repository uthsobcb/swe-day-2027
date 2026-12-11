import { confirm } from "@/server/modules/check-in/check-in.service";
import { confirmSchema } from "@/server/modules/check-in/check-in.schemas";
import { requireActiveAccount } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Records the check-in or consumption. 409 with details[0].message = result code when not admitted. */
export const POST = route(async (c) => confirm(requireActiveAccount(await c.actor()), await c.body(confirmSchema)));
