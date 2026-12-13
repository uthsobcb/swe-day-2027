import { getPaymentAdmin } from "@/server/modules/payment/payment.service";
import { route } from "@/server/utils/response";

export const GET = route<{ id: string }>(async (c) => getPaymentAdmin(await c.actor(), c.params.id));
