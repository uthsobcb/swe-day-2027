import { env } from "@/server/config/env";
import { AppError } from "@/server/utils/errors";

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Cookie-authenticated mutations must come from our own origin. Combined with SameSite=Lax
 * session cookies this blocks cross-site form posts and fetches. Auth.js routes use their own
 * CSRF token; cron and webhook routes opt out because they authenticate with secrets/signatures.
 */
export function checkCsrf(req: Request) {
  if (SAFE.has(req.method)) return;
  const allowed = new URL(env().APP_URL).origin;
  const origin = req.headers.get("origin");
  if (origin) {
    if (origin === allowed) return;
    throw new AppError("FORBIDDEN", "Cross-site request blocked.");
  }
  // Some clients omit Origin on same-origin requests; fall back to Fetch Metadata.
  const site = req.headers.get("sec-fetch-site");
  if (site === "same-origin") return;
  throw new AppError("FORBIDDEN", "Cross-site request blocked.");
}
