import { getPaymentAdmin } from "@/server/modules/payment/payment.service";
import { route } from "@/server/utils/response";

/** One payment with its history (payment.read). */
export const GET = route<{ id: string }>(async (c) => getPaymentAdmin(await c.actor(), c.params.id));
