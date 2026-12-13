import { z } from "zod";
import { decidePayment, PAYMENT_ACTIONS, type PaymentAction } from "@/server/modules/payment/payment.service";
import { invalid, notFound } from "@/server/utils/errors";
import { route } from "@/server/utils/response";

const body = z.strictObject({ reason: z.string().trim().min(3).max(500).nullable().default(null) });

/** POST /admin/payments/:id/{verify|reject|waive|refund}. Everything but verify needs a reason. */
export const POST = route<{ id: string; action: string }>(async (c) => {
  const action = c.params.action as PaymentAction;
  if (!PAYMENT_ACTIONS.includes(action)) throw notFound("Action");
  const { reason } = await c.body(body);
  if (action !== "verify" && !reason) throw invalid("Give a reason.", [{ path: "reason", message: "required" }]);
  return decidePayment(await c.actor(), c.params.id, action, reason, c.requestId);
});
