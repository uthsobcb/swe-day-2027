import { env } from "@/server/config/env";
import { logger } from "@/server/utils/logger";

export type EmailMessage = { to: string; subject: string; html: string; text: string; idempotencyKey: string };

/**
 * Resend over its REST API (no SDK needed). Without RESEND_API_KEY, development and test
 * log the message; production refuses, so the outbox retries instead of pretending it sent.
 */
export async function sendEmail(m: EmailMessage): Promise<void> {
  const e = env();
  if (!e.RESEND_API_KEY) {
    if (e.NODE_ENV === "production") throw new Error("Email delivery is not configured (RESEND_API_KEY missing).");
    logger.info("email (dev log provider)", { to: m.to, subject: m.subject, body: m.text });
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${e.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": m.idempotencyKey,
    },
    body: JSON.stringify({ from: e.EMAIL_FROM, to: [m.to], subject: m.subject, html: m.html, text: m.text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Resend responded ${res.status}: ${(await res.text()).slice(0, 300)}`);
}
