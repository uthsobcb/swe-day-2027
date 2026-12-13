import { env } from "@/server/config/env";
import { processOutbox } from "@/server/integrations/queue/outbox";
import { publishDueAnnouncements } from "@/server/modules/notification/announcement.service";
import { releaseExpiredReservations } from "@/server/modules/registration/registration.service";
import { safeEqual } from "@/server/security/token";
import { AppError, notFound } from "@/server/utils/errors";
import { route } from "@/server/utils/response";

const jobs: Record<string, () => Promise<unknown>> = {
  outbox: () => processOutbox(50),
  reservations: () => releaseExpiredReservations(),
  announcements: () => publishDueAnnouncements(),
};

/**
 * Scheduled jobs, called by Vercel Cron or any external scheduler with
 * `Authorization: Bearer $CRON_SECRET`. Every job is lease-based and safe to overlap or retry.
 */
const handler = route<{ job: string }>(
  async (c) => {
    const given = c.req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
    if (!safeEqual(given, env().CRON_SECRET)) throw new AppError("UNAUTHENTICATED", "Invalid cron credentials.");
    const run = jobs[c.params.job];
    if (!run) throw notFound("Job");
    return { job: c.params.job, result: await run() };
  },
  { csrf: false },
);

export const GET = handler;
export const POST = handler;
