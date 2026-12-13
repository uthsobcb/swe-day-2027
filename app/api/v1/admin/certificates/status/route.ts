import { z } from "zod";
import { setCertificateStatus } from "@/server/modules/certificate/certificate.service";
import { route } from "@/server/utils/response";

const schema = z.strictObject({ ids: z.array(z.string()).min(1).max(500), status: z.enum(["approved", "issued", "revoked"]), reason: z.string().trim().max(500).nullable().default(null) });

/** Approve, issue or revoke certificates, all or nothing. */
export const POST = route(async (c) => {
  const { ids, status, reason } = await c.body(schema);
  return setCertificateStatus(await c.actor(), ids, status, reason || null, c.requestId);
});
