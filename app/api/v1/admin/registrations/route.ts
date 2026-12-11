import { listRegistrations } from "@/server/modules/registration/admin-registration.service";
import { requirePermission } from "@/server/security/authorization";
import { route, withMeta } from "@/server/utils/response";

/** ?status&paymentStatus&verificationStatus&segment&department&batch&category&q&page&pageSize&sort */
export const GET = route(async (c) => {
  requirePermission(await c.actor(), "registration.read");
  const { rows, meta } = await listRegistrations(c.url.searchParams);
  return withMeta(rows, meta);
});
