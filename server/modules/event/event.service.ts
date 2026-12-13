import type { ClientSession } from "mongoose";
import { CURRENT_EVENT_SLUG } from "@/server/config/constants";
import { EventSettings } from "@/server/models/event-settings.model";
import { AppError } from "@/server/utils/errors";

export async function currentEvent(session?: ClientSession) {
  const ev = await EventSettings.findOne({ eventSlug: CURRENT_EVENT_SLUG }).session(session ?? null).lean();
  if (!ev) throw new AppError("SERVICE_UNAVAILABLE", "The event is not configured yet. Run `npm run db:seed`.");
  return ev;
}
export type EventDoc = Awaited<ReturnType<typeof currentEvent>>;

/** A window is open when its switch is on and now is inside the configured timestamps (server time is authoritative). */
export function windowOpen(enabled: boolean, opensAt: Date | null | undefined, closesAt: Date | null | undefined, now = new Date()) {
  return enabled && (!opensAt || now >= opensAt) && (!closesAt || now < closesAt);
}

export const eventRegistrationOpen = (ev: EventDoc, now = new Date()) => windowOpen(ev.registrationEnabled, ev.registrationOpensAt, ev.registrationClosesAt, now);

type FeeSegment = { slug: string; feeMinorUnits?: number | null; feeChargedOn?: string | null };

/**
 * Event fee for a category plus the per-person fee of each selected segment charged at
 * registration. Segments charged on approval are added when the team is selected.
 */
export function registrationFee(ev: EventDoc, category: string, segments: FeeSegment[]) {
  const base = feeFor(ev, category);
  const charged = segments.filter((s) => s.feeChargedOn !== "approval" && Number.isInteger(s.feeMinorUnits) && s.feeMinorUnits! > 0);
  const amountMinorUnits = base.amountMinorUnits + charged.reduce((n, s) => n + s.feeMinorUnits!, 0);
  return { amountMinorUnits, rule: [base.rule, ...charged.map((s) => `segment:${s.slug}`)].join("+") };
}

/** Fee in minor units for a category. Unconfigured categories are free. */
export function feeFor(ev: EventDoc, category: string): { amountMinorUnits: number; rule: string } {
  const by = ((ev.feeConfiguration as { byCategory?: Record<string, number> } | null)?.byCategory ?? {}) as Record<string, number>;
  const amount = Number.isInteger(by[category]) && by[category] > 0 ? by[category] : 0;
  return { amountMinorUnits: amount, rule: amount ? `category:${category}` : "free" };
}

/**
 * The event day's wall-clock "HH:MM" in Asia/Dhaka as an absolute time.
 * ponytail: Asia/Dhaka has no DST, so a fixed +06:00 is exact; use Intl if the timezone ever changes.
 */
export function atEventTime(eventDate: Date, hhmm: string) {
  const day = new Date(eventDate.getTime() + 6 * 3_600_000).toISOString().slice(0, 10);
  return new Date(`${day}T${hhmm}:00+06:00`);
}
