import { beforeEach, describe, expect, it } from "vitest";
import { Announcement, Certificate, Notification, Participant, Registration, RoleAssignment, ScheduleActivity, SegmentRegistration, Team, User } from "@/server/models";
import { generateEligible, myCertificates, setCertificateStatus, verifyCertificate, certificatePdf } from "@/server/modules/certificate/certificate.service";
import { announcementsFor, audienceCount, createAnnouncement, publicAnnouncements, publishDueAnnouncements, setAnnouncementStatus } from "@/server/modules/notification/announcement.service";
import { listNotifications, markAllRead, markRead, notify, unreadCount } from "@/server/modules/notification/notification.service";
import { activitySchema, favorites, listPublishedSchedule, listScheduleAdmin, saveActivity, setScheduleStatus, toggleFavorite } from "@/server/modules/schedule/schedule.service";
import { resetDb } from "./db";
import { seedEvent, seedSegment, signUp } from "./fixtures";
import { actor } from "./helpers";

let eventId: Awaited<ReturnType<typeof seedEvent>>["_id"];
let soloId: string;
const admin = () => actor(undefined, [{ role: "eventAdmin" }]);
const coordinator = () => actor(undefined, [{ role: "segmentCoordinator", segmentIds: [soloId] }]);
const base = { priority: "normal" as const, pinned: false, expiresAt: null };

beforeEach(async () => {
  await resetDb();
  eventId = (await seedEvent())._id;
  soloId = String((await seedSegment(eventId, "solo"))._id);
  await seedSegment(eventId, "duo");
});

describe("notifications", () => {
  it("are idempotent per key, private to their owner and paginated", async () => {
    const [a, b] = [await signUp([]), await signUp([])];
    expect(await notify([a.userId, a.userId, b.userId], "k1", { type: "announcement", title: "Hi" })).toBe(2);
    expect(await notify([a.userId], "k1", { type: "announcement", title: "Hi again" })).toBe(0);
    for (let i = 0; i < 3; i++) await notify([a.userId], `k${i + 2}`, { type: "schedule", title: `N${i}` });
    const page1 = await listNotifications(String(a.userId), { limit: 2 });
    expect(page1.items.map((n) => n.title)).toEqual(["N2", "N1"]);
    const page2 = await listNotifications(String(a.userId), { limit: 2, before: page1.nextBefore! });
    expect(page2.items.map((n) => n.title)).toEqual(["N0", "Hi"]);

    const theirs = (await listNotifications(String(b.userId), { limit: 5 })).items[0].id;
    await expect(markRead(String(a.userId), theirs)).rejects.toMatchObject({ status: 404 });
    await markRead(String(b.userId), theirs);
    expect(await unreadCount(String(b.userId))).toBe(0);
    expect(await markAllRead(String(a.userId))).toEqual({ updated: 4 });
  });
});

describe("announcements", () => {
  it("reach only their audience, and coordinators only their segments", async () => {
    const inSolo = await signUp(["solo"]);
    const inDuo = await signUp(["duo"]);
    await expect(createAnnouncement(coordinator(), { ...base, title: "To all", message: "x", audience: "all", segment: null }, "req")).rejects.toMatchObject({ status: 403 });
    await expect(createAnnouncement(coordinator(), { ...base, title: "To duo", message: "x", audience: "segment", segment: "duo" }, "req")).rejects.toMatchObject({ status: 403 });

    const a = await createAnnouncement(coordinator(), { ...base, title: "Solo briefing", message: "Room 3", audience: "segment", segment: "solo" }, "req");
    expect(await audienceCount(coordinator(), "segment", "solo")).toBe(1);
    expect(await announcementsFor(String(inSolo.userId))).toEqual([]);
    await setAnnouncementStatus(coordinator(), a.id, "publish", null, "req");
    expect((await Announcement.findById(a.id).lean())!.recipientCount).toBe(1);
    expect((await announcementsFor(String(inSolo.userId))).map((x) => x.title)).toEqual(["Solo briefing"]);
    expect(await announcementsFor(String(inDuo.userId))).toEqual([]);
    expect(await Notification.countDocuments({ userId: inDuo.userId })).toBe(0);
    expect(await publicAnnouncements()).toEqual([]);
    await expect(setAnnouncementStatus(coordinator(), a.id, "publish", null, "req")).rejects.toMatchObject({ status: 409 });
  });

  it("publishes scheduled announcements when due, once", async () => {
    const p = await signUp([]);
    const a = await createAnnouncement(admin(), { ...base, title: "Doors open", message: "9am", audience: "all", segment: null }, "req");
    await expect(setAnnouncementStatus(admin(), a.id, "schedule", new Date(Date.now() - 1000).toISOString(), "req")).rejects.toMatchObject({ status: 422 });
    await setAnnouncementStatus(admin(), a.id, "schedule", new Date(Date.now() + 60_000).toISOString(), "req");
    expect(await publishDueAnnouncements()).toEqual({ published: 0 });
    await Announcement.updateOne({ _id: a.id }, { $set: { scheduledAt: new Date(Date.now() - 1000) } });
    expect(await publishDueAnnouncements()).toEqual({ published: 1 });
    expect(await publishDueAnnouncements()).toEqual({ published: 0 });
    expect(await Notification.countDocuments({ userId: p.userId, type: "announcement" })).toBe(1);
    expect((await publicAnnouncements()).map((x) => x.title)).toEqual(["Doors open"]);
    await setAnnouncementStatus(admin(), a.id, "archive", null, "req");
    expect(await announcementsFor(String(p.userId))).toEqual([]);
  });
});

describe("schedule", () => {
  it("drafts stay hidden until published; favourites only take published activities", async () => {
    const p = await signUp([]);
    const act = { title: "Opening", description: "", localStartTime: "09:00", localEndTime: "10:00", category: "ceremony" as const, venues: [], segments: ["solo"] };
    await expect(saveActivity(coordinator(), "opening", act, "req")).rejects.toMatchObject({ status: 403 });
    expect(await saveActivity(admin(), "opening", act, "req")).toEqual({ key: "opening", live: false });
    expect(await listPublishedSchedule()).toEqual([]);
    await expect(toggleFavorite(p.participant._id, "opening")).rejects.toMatchObject({ status: 404 });
    expect(await setScheduleStatus(admin(), "published", "req")).toEqual({ changed: 1 });
    expect(await Notification.countDocuments({ userId: p.userId, type: "schedule" })).toBe(1);
    expect((await saveActivity(admin(), "opening", { ...act, localStartTime: "09:30" }, "req")).live).toBe(true);
    expect((await listPublishedSchedule())[0]).toMatchObject({ localStartTime: "09:30", segments: ["solo"] });
    expect(await toggleFavorite(p.participant._id, "opening")).toEqual(["opening"]);
    expect(await toggleFavorite(p.participant._id, "opening")).toEqual([]);
    expect(await favorites(p.participant._id)).toEqual([]);
    expect((await listScheduleAdmin(admin()))[0]).toMatchObject({ key: "opening", status: "published" });
    expect(activitySchema.safeParse({ ...act, localEndTime: "08:00" }).success).toBe(false);
    expect(await ScheduleActivity.countDocuments()).toBe(1);
  });
});

describe("certificates", () => {
  async function confirmedIn(slug: string, segmentId: string) {
    const p = await signUp([slug]);
    await Registration.updateOne({ participantId: p.participant._id }, { $set: { registrationStatus: "confirmed" } });
    await SegmentRegistration.updateOne({ participantId: p.participant._id, segmentId }, { $set: { status: "approved" } });
    return p;
  }

  it("generates from records, needs approval before issue, and verification fails once revoked", async () => {
    const ok = await confirmedIn("solo", soloId);
    const pending = await signUp(["solo"]);
    await SegmentRegistration.updateOne({ participantId: pending.participant._id }, { $set: { status: "approved" } });
    await expect(generateEligible(coordinator(), "competition", "solo", "req")).rejects.toMatchObject({ status: 403 });
    expect(await generateEligible(admin(), "competition", "solo", "req")).toEqual({ created: 1 });
    expect(await generateEligible(admin(), "competition", "solo", "req")).toEqual({ created: 0 });
    await expect(generateEligible(admin(), "winner", "solo", "req")).rejects.toMatchObject({ status: 409 });
    await expect(generateEligible(admin(), "special", null, "req")).rejects.toMatchObject({ status: 422 });
    expect(await generateEligible(admin(), "participation", null, "req")).toEqual({ created: 0 }); // nobody checked in

    const [c] = await myCertificates(ok.participant._id);
    expect(c).toMatchObject({ status: "eligible", title: "SOLO: Certificate of Participation", segment: "solo" });
    await expect(setCertificateStatus(admin(), [c.id], "issued", null, "req")).rejects.toMatchObject({ status: 409 });
    await expect(certificatePdf(ok.participant._id, c.id)).rejects.toMatchObject({ status: 409 });
    await setCertificateStatus(admin(), [c.id], "approved", "Checked", "req");
    await Participant.updateOne({ _id: ok.participant._id }, { $set: { fullName: "Renamed Later" } });
    await setCertificateStatus(admin(), [c.id], "issued", null, "req");
    await Participant.updateOne({ _id: ok.participant._id }, { $set: { fullName: "Renamed Again" } });

    const { bytes } = await certificatePdf(ok.participant._id, c.id);
    expect(Buffer.from(bytes).subarray(0, 4).toString()).toBe("%PDF");
    await expect(certificatePdf(pending.participant._id, c.id)).rejects.toMatchObject({ status: 404 });
    expect(await Notification.countDocuments({ userId: ok.userId, type: "certificate" })).toBe(1);

    const doc = await Certificate.findById(c.id).select("+verificationTokenCiphertext").lean();
    const { decrypt } = await import("@/server/security/token");
    const token = decrypt(doc!.verificationTokenCiphertext!, Buffer.alloc(32, 7).toString("base64"), `certificate:${c.id}`);
    expect(await verifyCertificate(token)).toMatchObject({ valid: true, recipientName: "Renamed Later", title: "SOLO: Certificate of Participation" });
    await expect(verifyCertificate("x".repeat(43))).rejects.toMatchObject({ status: 404 });
    await expect(setCertificateStatus(admin(), [c.id], "revoked", null, "req")).rejects.toMatchObject({ status: 422 });
    await setCertificateStatus(admin(), [c.id], "revoked", "Issued in error", "req");
    expect(await verifyCertificate(token)).toEqual({ valid: false, reference: c.reference, status: "revoked" });
  });

  it("team leaders and judges are audiences too", async () => {
    const lead = await signUp(["solo"]);
    await Team.create({ eventId, segmentId: soloId, name: "T", teamReference: "SWE-TEAM-0001", leaderParticipantId: lead.participant._id, members: [{ participantId: lead.participant._id, role: "leader", joinedAt: new Date() }] });
    const judge = await User.create({ name: "J", email: "j@example.com", normalizedEmail: "j@example.com", accountStatus: "active" });
    await RoleAssignment.create({ userId: judge._id, role: "judge", segmentIds: [soloId] });
    expect(await audienceCount(coordinator(), "team_leaders", "solo")).toBe(1);
    expect(await audienceCount(coordinator(), "judges", "solo")).toBe(1);
    const a = await createAnnouncement(coordinator(), { ...base, title: "Judges", message: "Rubric is live", audience: "judges", segment: "solo" }, "req");
    await setAnnouncementStatus(coordinator(), a.id, "publish", null, "req");
    expect((await announcementsFor(String(judge._id))).map((x) => x.title)).toEqual(["Judges"]);
    expect(await announcementsFor(String(lead.userId))).toEqual([]);
  });
});
