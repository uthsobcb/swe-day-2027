import { z } from "zod";
import { setScheduleStatus } from "@/server/modules/schedule/schedule.service";
import { invalidatePublicContent } from "@/server/modules/public/cached";
import { route } from "@/server/utils/response";

/** { status: "published" } publishes every draft and notifies participants; "draft" hides the schedule. */
export const POST = route(async (c) => {
  const r = await setScheduleStatus(await c.actor(), (await c.body(z.strictObject({ status: z.enum(["draft", "published"]) }))).status, c.requestId);
  invalidatePublicContent();
  return r;
});
