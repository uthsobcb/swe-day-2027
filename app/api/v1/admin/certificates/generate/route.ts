import { generateEligible } from "@/server/modules/certificate/certificate.service";
import { route } from "@/server/utils/response";
import { generateSchema } from "@/server/modules/certificate/certificate.schemas";

/** Creates "eligible" records from attendance, approvals or published awards. Nothing is issued. */
export const POST = route(async (c) => {
  const { type, segment } = await c.body(generateSchema);
  return generateEligible(await c.actor(), type, segment, c.requestId);
});
