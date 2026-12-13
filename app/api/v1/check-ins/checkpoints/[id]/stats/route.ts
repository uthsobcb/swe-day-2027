import { checkpointStats } from "@/server/modules/check-in/check-in.service";
import { requireActiveAccount } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Counts for one checkpoint the caller is assigned to. */
export const GET = route<{ id: string }>(async (c) => checkpointStats(requireActiveAccount(await c.actor()), c.params.id));
