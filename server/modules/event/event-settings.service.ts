import "server-only";
import { z } from "zod";
import { withTransaction } from "@/server/database/transaction";
import { EventSettings } from "@/server/models/event-settings.model";
import { audit } from "@/server/modules/audit/audit.service";
import type { Actor } from "@/server/security/authentication";
import { requirePermission } from "@/server/security/authorization";
import { conflict } from "@/server/utils/errors";
import { ScheduleActivity } from "@/server/models/schedule.model";
import { atEventTime, currentEvent, type EventDoc } from "./event.service";

const when = z.iso.datetime({ offset: true }).nullable();
export const eventSettingsSchema = z
  .strictObject({
    eventDate: when,
    registrationEnabled: z.boolean(),
    registrationOpensAt: when,
    registrationClosesAt: when,
    maximumParticipants: z.number().int().min(1).max(100_000).nullable(),
    emailVerificationRequired: z.boolean(),
    manualApprovalRequired: z.boolean(),
    contactEmail: z.email().max(254).nullable(),
    contactPhone: z.string().trim().max(30).nullable(),
  })
  .partial()
  .refine((v) => !v.registrationOpensAt || !v.registrationClosesAt || v.registrationOpensAt < v.registrationClosesAt, { path: ["registrationClosesAt"], message: "Must be after the opening time" });
export type EventSettingsPatch = z.infer<typeof eventSettingsSchema>;

const view = (ev: EventDoc) => {
  const contact = (ev.contactInformation ?? {}) as { email?: string | null; phone?: string | null };
  return {
    eventDate: ev.eventDate, registrationEnabled: ev.registrationEnabled, registrationOpensAt: ev.registrationOpensAt, registrationClosesAt: ev.registrationClosesAt,
    maximumParticipants: ev.maximumParticipants, reservedCount: ev.reservedCount, emailVerificationRequired: ev.emailVerificationRequired, manualApprovalRequired: ev.manualApprovalRequired,
    contactEmail: contact.email ?? null, contactPhone: contact.phone ?? null,
  };
};

export async function eventSettingsAdmin(actor: Actor | null) {
  requirePermission(actor, "audit.read");
  return view(await currentEvent());
}

/** Super administrators change the event's registration rules and published facts. Audited with before/after. */
export async function updateEventSettings(actorOrNull: Actor | null, patch: EventSettingsPatch, requestId: string) {
  const actor = requirePermission(actorOrNull, "settings.manage");
  return withTransaction(async (session) => {
    const ev = await currentEvent(session);
    const before = view(ev);
    const merged = { ...before, ...patch };
    if (merged.registrationOpensAt && merged.registrationClosesAt && new Date(merged.registrationOpensAt) >= new Date(merged.registrationClosesAt)) throw conflict("Registration must close after it opens.");
    if (merged.maximumParticipants != null && merged.maximumParticipants < ev.reservedCount) throw conflict(`${ev.reservedCount} seats are already taken; the limit can't be lower.`);
    const { contactEmail, contactPhone, ...rest } = patch;
    const set: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rest)) set[k] = typeof v === "string" ? new Date(v) : v;
    if (contactEmail !== undefined) set["contactInformation.email"] = contactEmail;
    if (contactPhone !== undefined) set["contactInformation.phone"] = contactPhone || null;
    await EventSettings.updateOne({ _id: ev._id }, { $set: set }, { session });
    if (patch.eventDate !== undefined) {
      // Schedule times are wall-clock on the event day; move every activity to the new day.
      const acts = await ScheduleActivity.find({ eventId: ev._id }).select("localStartTime localEndTime").session(session).lean();
      const date = patch.eventDate ? new Date(patch.eventDate) : null;
      if (acts.length)
        await ScheduleActivity.bulkWrite(acts.map((a) => ({ updateOne: { filter: { _id: a._id }, update: { $set: { startsAt: date && atEventTime(date, a.localStartTime), endsAt: date && atEventTime(date, a.localEndTime) } } } })), { session });
    }
    const after = view((await currentEvent(session))!);
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: "event.settings", resourceType: "EventSettings", resourceId: String(ev._id), previousState: before, newState: after, requestId }, session);
    return after;
  });
}
