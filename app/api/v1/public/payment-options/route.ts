import { paymentOptions } from "@/server/modules/payment/payment.service";
import { route } from "@/server/utils/response";

/** Whether a fee is collected and the active accounts to pay into. Shown during registration and in the portal. */
export const GET = route(() => paymentOptions(), { cacheControl: "public, max-age=60" });
