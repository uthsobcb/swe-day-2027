import { participantForUser } from "@/server/modules/participant/participant.service";
import { ticketPdf } from "@/server/modules/ticket/ticket-pdf";
import { requireAuth } from "@/server/security/authorization";
import { RawResponse, route } from "@/server/utils/response";

/** The caller's active ticket as a PDF, generated on demand. */
export const GET = route(async (c) => {
  const p = await participantForUser(requireAuth(await c.actor()).userId);
  const { bytes, filename } = await ticketPdf(String(p._id));
  return new RawResponse(
    new Response(Buffer.from(bytes), {
      headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${filename}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
    }),
  );
});
