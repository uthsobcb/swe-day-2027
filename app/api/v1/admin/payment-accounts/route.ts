import { paymentAccountsAdmin, savePaymentAccounts } from "@/server/modules/payment/payment.service";
import { paymentAccountsSchema } from "@/server/modules/payment/payment.schemas";
import { invalidatePublicContent } from "@/server/modules/public/cached";
import { route } from "@/server/utils/response";

/** Accounts participants send fees to (bKash, Nagad, bank…), active or not. Requires payment.verify. */
export const GET = route(async (c) => paymentAccountsAdmin(await c.actor()));

/** Replaces the whole list and the "collect fees" switch. Only active accounts are shown to participants. Requires payment.verify. */
export const PUT = route(async (c) => {
  const out = await savePaymentAccounts(await c.actor(), await c.body(paymentAccountsSchema), c.requestId);
  invalidatePublicContent();
  return out;
});
