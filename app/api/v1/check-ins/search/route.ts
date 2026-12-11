import { searchForCheckIn } from "@/server/modules/check-in/check-in.service";
import { requireActiveAccount } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

export const GET = route(async (c) => searchForCheckIn(requireActiveAccount(await c.actor()), c.url.searchParams.get("q") ?? ""));
