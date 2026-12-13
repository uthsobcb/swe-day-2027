import { listPaymentsAdmin } from "@/server/modules/payment/payment.service";
import { route, withMeta } from "@/server/utils/response";

/** Payments, filterable by status and searchable by reference (payment.read). */
export const GET = route(async (c) => {
  const { rows, meta } = await listPaymentsAdmin(await c.actor(), c.url.searchParams);
  return withMeta(rows, meta);
});
