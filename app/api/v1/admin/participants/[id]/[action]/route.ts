import { z } from "zod";
import { addParticipantNote, assignSegment, setAccountStatus } from "@/server/modules/participant/participant-admin.service";
import { notFound } from "@/server/utils/errors";
import { route } from "@/server/utils/response";

const reason = z.strictObject({ reason: z.string().trim().min(3).max(500) });
const note = z.strictObject({ text: z.string().trim().min(2).max(1000) });
const segment = z.strictObject({ segment: z.string().trim().max(60) });

/** POST /admin/participants/:id/{suspend|reactivate|notes|segments}. All need participant.update. Body: suspend/reactivate { reason }, notes { text }, segments { segment }. */
export const POST = route<{ id: string; action: string }>(async (c) => {
  const { id, action } = c.params;
  const actor = await c.actor();
  switch (action) {
    case "suspend":
    case "reactivate":
      await setAccountStatus(actor, id, action === "suspend" ? "suspended" : "active", (await c.body(reason)).reason, c.requestId);
      return { ok: true };
    case "notes":
      await addParticipantNote(actor, id, (await c.body(note)).text, c.requestId);
      return { ok: true };
    case "segments":
      await assignSegment(actor, id, (await c.body(segment)).segment, c.requestId);
      return { ok: true };
    default:
      throw notFound("Action");
  }
});
