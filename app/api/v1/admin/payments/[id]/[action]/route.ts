import { decidePayment, PAYMENT_ACTIONS, type PaymentAction } from "@/server/modules/payment/payment.service";
import { invalid, notFound } from "@/server/utils/errors";
import { route } from "@/server/utils/response";
import { decisionSchema } from "@/server/modules/payment/payment.schemas";

/** POST /admin/payments/:id/{verify|reject|waive|refund}. Everything but verify needs a reason. Requires payment.verify (refund: payment.refund); nobody may decide their own payment. */
export const POST = route<{ id: string; action: string }>(async (c) => {
  const action = c.params.action as PaymentAction;
  if (!PAYMENT_ACTIONS.includes(action)) throw notFound("Action");
  const { reason } = await c.body(decisionSchema);
  if (action !== "verify" && !reason) throw invalid("Give a reason.", [{ path: "reason", message: "required" }]);
  return decidePayment(await c.actor(), c.params.id, action, reason, c.requestId);
});
