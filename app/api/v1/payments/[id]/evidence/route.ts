import { z } from "zod";
import { participantForUser } from "@/server/modules/participant/participant.service";
import { submitEvidence } from "@/server/modules/payment/payment.service";
import { enforce, LIMITS } from "@/server/security/rate-limit";
import { requireActiveAccount } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

const body = z.strictObject({
  method: z.string().trim().min(2).max(40),
  transactionId: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{6,40}$/, "Enter the transaction ID exactly as your receipt shows it."),
});

/** The participant reports a transfer. Finance staff verify it; this never marks anything paid. */
export const POST = route<{ id: string }>(async (c) => {
  const actor = requireActiveAccount(await c.actor());
  await enforce(LIMITS.paymentEvidence, actor.userId);
  const p = await participantForUser(actor.userId);
  await submitEvidence(p._id, c.params.id, await c.body(body), actor.userId, c.requestId);
  return { status: "pending" };
});
