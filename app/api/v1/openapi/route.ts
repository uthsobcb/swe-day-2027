import spec from "@/docs/openapi.json";
import { env } from "@/server/config/env";
import { requirePermission } from "@/server/security/authorization";
import { route } from "@/server/utils/response";

/** The OpenAPI 3.1 reference. Open in development; in production only for staff who can read the audit log. Load it into any OpenAPI viewer. */
export const GET = route(async (c) => {
  if (env().NODE_ENV === "production") requirePermission(await c.actor(), "audit.read");
  return spec;
});
