import { certificatePdf } from "@/server/modules/certificate/certificate.service";
import { participantForUser } from "@/server/modules/participant/participant.service";
import { requireAuth } from "@/server/security/authorization";
import { RawResponse, route } from "@/server/utils/response";

/** The owner's issued certificate as a PDF, generated from the issued snapshot. */
export const GET = route<{ id: string }>(async (c) => {
  const p = await participantForUser(requireAuth(await c.actor()).userId);
  const { bytes, filename } = await certificatePdf(p._id, c.params.id);
  return new RawResponse(
    new Response(Buffer.from(bytes), {
      headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${filename}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
    }),
  );
});
