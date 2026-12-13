import { z } from "zod";
import { CERTIFICATE_TYPES } from "@/server/models/certificate.model";
import { generateEligible } from "@/server/modules/certificate/certificate.service";
import { route } from "@/server/utils/response";

/** Creates "eligible" records from attendance, approvals or published awards. Nothing is issued. */
export const POST = route(async (c) => {
  const { type, segment } = await c.body(z.strictObject({ type: z.enum(CERTIFICATE_TYPES), segment: z.string().max(80).nullable().default(null) }));
  return generateEligible(await c.actor(), type, segment, c.requestId);
});
