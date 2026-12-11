import { pingDb } from "@/server/database/connection";

/** Readiness: the database answers. Minimal output; diagnostics live in logs. */
export async function GET() {
  const db = await pingDb();
  return Response.json({ status: db ? "ready" : "unavailable" }, { status: db ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
