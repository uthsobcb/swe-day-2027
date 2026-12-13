import { assignedCheckpoints } from "@/server/modules/check-in/check-in.service";
import { requireActiveAccount } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Checkpoints the caller (a volunteer) is assigned to. */
export const GET = route(async (c) => assignedCheckpoints(requireActiveAccount(await c.actor())));
