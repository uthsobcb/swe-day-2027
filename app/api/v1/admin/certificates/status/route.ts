import { setCertificateStatus } from "@/server/modules/certificate/certificate.service";
import { route } from "@/server/utils/response";
import { certificateStatusSchema } from "@/server/modules/certificate/certificate.schemas";

/** Approve or issue (certificate.issue) or revoke (certificate.revoke, reason required) certificates, all or nothing. */
export const POST = route(async (c) => {
  const { ids, status, reason } = await c.body(certificateStatusSchema);
  return setCertificateStatus(await c.actor(), ids, status, reason || null, c.requestId);
});
