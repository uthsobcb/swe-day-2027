import { beforeEach, describe, expect, it } from "vitest";
import { AuditLog, ScheduleActivity } from "@/server/models";
import { eventSettingsAdmin, eventSettingsSchema, updateEventSettings } from "@/server/modules/event/event-settings.service";
import { registrationStatus } from "@/server/modules/public/public.service";
import { buildGrants } from "@/server/security/authorization";
import type { Actor } from "@/server/security/authentication";
import { resetDb } from "./db";
import { seedEvent } from "./fixtures";

const actor = (roles: Actor["roles"]): Actor => ({
  userId: "000000000000000000000009", name: "x", email: "x@example.com", primaryRole: roles[0] ?? "participant", accountStatus: "active", emailVerified: true, roles,
  grants: buildGrants(roles.map((role) => ({ role, segmentIds: [], checkpointIds: [], permissions: [] }))),
});

beforeEach(async () => {
  await resetDb();
  await seedEvent({ reservedCount: 5 });
});

describe("event settings", () => {
  it("only super administrators change them; changes are enforced and audited", async () => {
    expect((await eventSettingsAdmin(actor(["eventAdmin"]))).registrationEnabled).toBe(true);
    await expect(updateEventSettings(actor(["eventAdmin"]), { registrationEnabled: false }, "r")).rejects.toMatchObject({ status: 403 });
    const out = await updateEventSettings(actor(["superAdmin"]), { registrationEnabled: false, contactEmail: "team@example.com", registrationClosesAt: "2027-01-20T18:00:00+06:00" }, "r");
    expect(out).toMatchObject({ registrationEnabled: false, contactEmail: "team@example.com" });
    expect(new Date(out.registrationClosesAt!).toISOString()).toBe("2027-01-20T12:00:00.000Z");
    expect((await registrationStatus()).open).toBe(false);
    expect(await AuditLog.countDocuments({ action: "event.settings" })).toBe(1);
  });

  it("rejects impossible windows and a limit below seats already taken", async () => {
    expect(eventSettingsSchema.safeParse({ registrationOpensAt: "2027-01-02T00:00:00Z", registrationClosesAt: "2027-01-01T00:00:00Z" }).success).toBe(false);
    expect(eventSettingsSchema.safeParse({ bogus: 1 }).success).toBe(false);
    await expect(updateEventSettings(actor(["superAdmin"]), { maximumParticipants: 3 }, "r")).rejects.toMatchObject({ status: 409 });
    await updateEventSettings(actor(["superAdmin"]), { registrationClosesAt: "2027-01-01T00:00:00Z" }, "r");
    await expect(updateEventSettings(actor(["superAdmin"]), { registrationOpensAt: "2027-02-01T00:00:00Z" }, "r")).rejects.toMatchObject({ status: 409 });
  });

  it("moving the event date moves every schedule activity with it", async () => {
    const ev = await (await import("@/server/models")).EventSettings.findOne().lean();
    await ScheduleActivity.create({ eventId: ev!._id, key: "opening", title: "Opening", localStartTime: "09:30", localEndTime: "10:00", category: "ceremony", publicationStatus: "published" });
    await updateEventSettings(actor(["superAdmin"]), { eventDate: "2027-01-27T08:00:00+06:00" }, "r");
    const a = await ScheduleActivity.findOne({ key: "opening" }).lean();
    expect(a!.startsAt!.toISOString()).toBe("2027-01-27T03:30:00.000Z"); // 09:30 Dhaka
    expect(a!.endsAt!.toISOString()).toBe("2027-01-27T04:00:00.000Z");
  });
});
