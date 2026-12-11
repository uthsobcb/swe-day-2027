import { verify } from "@/server/modules/check-in/check-in.service";
import { verifySchema } from "@/server/modules/check-in/check-in.schemas";
import { requireActiveAccount } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** Preview only: always 200 with an explicit result code; nothing is recorded. */
export const POST = route(async (c) => verify(requireActiveAccount(await c.actor()), await c.body(verifySchema)));
