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

/** Fee in minor units for a category. Unconfigured categories are free. */
export function feeFor(ev: EventDoc, category: string): { amountMinorUnits: number; rule: string } {
  const by = ((ev.feeConfiguration as { byCategory?: Record<string, number> } | null)?.byCategory ?? {}) as Record<string, number>;
  const amount = Number.isInteger(by[category]) && by[category] > 0 ? by[category] : 0;
  return { amountMinorUnits: amount, rule: amount ? `category:${category}` : "free" };
}
