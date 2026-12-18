import { formatReference } from "@/server/utils/identifiers";
import { beforeEach, describe, expect, it } from "vitest";
import { EventSettings, Outbox, Registration, Segment, SegmentRegistration } from "@/server/models";
import { withTransaction } from "@/server/database/transaction";
import { verifyEmail } from "@/server/modules/auth/auth.service";
import { applyAction, bulkAction, listRegistrations } from "@/server/modules/registration/admin-registration.service";
import { loadRegistrationFor } from "@/server/modules/registration/access";
import { cancelRegistration, createRegistration, registerForSegment, releaseExpiredReservations, submitRegistration, withdrawFromSegment } from "@/server/modules/registration/registration.service";
import { updateMyProfile } from "@/server/modules/participant/participant.service";
import { buildGrants } from "@/server/security/authorization";
import type { Actor } from "@/server/security/authentication";
import { resetDb } from "./db";
import { seedEvent, seedSegment, signUp } from "./fixtures";

const admin = { userId: "000000000000000000000001", role: "eventAdmin" };
const actorFor = (userId: string, roles: Actor["roles"] = []): Actor => ({
  userId, name: "x", email: "x@example.com", primaryRole: "participant", accountStatus: "active", emailVerified: true, roles,
  grants: buildGrants(roles.map((role) => ({ role, segmentIds: [], checkpointIds: [], permissions: [] }))),
});

let eventId: import("mongoose").Types.ObjectId;
beforeEach(async () => {
  await resetDb();
  eventId = (await seedEvent())._id;
  await seedSegment(eventId, "hack");
  await seedSegment(eventId, "ctf");
});

describe("sign-up with segments", () => {
  it("creates account, profile, pending registration and segment seats in one transaction", async () => {
    const { participant, registrationReference } = await signUp(["hack", "ctf"]);
    expect(registrationReference).toBe(formatReference("registration", 1));
    const reg = await Registration.findOne({ participantId: participant._id }).lean();
    expect(reg).toMatchObject({ registrationStatus: "pending", verificationStatus: "pending", paymentStatus: "notRequired", holdsSeat: true });
    expect(await SegmentRegistration.countDocuments({ participantId: participant._id, status: "pending" })).toBe(2);
    expect((await EventSettings.findById(eventId).lean())!.reservedCount).toBe(1);
    expect((await Segment.findOne({ slug: "hack" }).lean())!.reservedCount).toBe(1);
  });

  it("rolls everything back when a segment is not open", async () => {
    await seedSegment(eventId, "closed", { lifecycleStatus: "registrationClosed" });
    await expect(signUp(["hack", "closed"])).rejects.toMatchObject({ status: 422 });
    expect(await Registration.countDocuments()).toBe(0);
    expect((await Segment.findOne({ slug: "hack" }).lean())!.reservedCount).toBe(0);
  });

  it("treats the closing timestamp as authoritative even if the status still says open", async () => {
    await Segment.updateOne({ slug: "hack" }, { $set: { registrationClosesAt: new Date(Date.now() - 1000) } });
    await expect(signUp(["hack"])).rejects.toMatchObject({ status: 422 });
  });

  it("refuses ineligible participant categories", async () => {
    await Segment.updateOne({ slug: "hack" }, { $set: { "eligibilityRules.categories": ["student"] } });
    await expect(signUp(["hack"], { category: "faculty" })).rejects.toMatchObject({ status: 422 });
  });

  it("refuses when event registration is closed", async () => {
    await EventSettings.updateOne({ _id: eventId }, { $set: { registrationEnabled: false } });
    await expect(signUp(["hack"])).rejects.toMatchObject({ status: 409 });
  });

  it("snapshots the fee and later fee changes do not touch it", async () => {
    await EventSettings.updateOne({ _id: eventId }, { $set: { paymentRequired: true, feeConfiguration: { currency: "BDT", byCategory: { student: 50000 } } } });
    const { participant } = await signUp(["hack"]);
    await EventSettings.updateOne({ _id: eventId }, { $set: { feeConfiguration: { currency: "BDT", byCategory: { student: 99900 } } } });
    const reg = await Registration.findOne({ participantId: participant._id }).lean();
    expect(reg!.feeSnapshot!.amountMinorUnits).toBe(50000);
    expect(reg!.paymentStatus).toBe("pending");
    expect(reg!.reservationExpiresAt).toBeInstanceOf(Date);
  });
});

describe("capacity under concurrency", () => {
  it("gives the last segment seat to exactly one of two simultaneous requests", async () => {
    await Segment.updateOne({ slug: "hack" }, { $set: { participantCapacity: 1 } });
    const a = await signUp(undefined);
    const b = await signUp(undefined);
    // Both hold a general registration without segments first.
    for (const p of [a, b]) await withTransaction((s) => createRegistration({ participantId: p.participant._id, segmentSlugs: [], submit: true }, admin, s));
    const res = await Promise.allSettled([a, b].map((p) => withTransaction((s) => registerForSegment(String(p.participant._id), "hack", admin, s))));
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await Segment.findOne({ slug: "hack" }).lean())!.reservedCount).toBe(1);
    expect(await SegmentRegistration.countDocuments({ status: { $in: ["pending", "approved"] } })).toBe(1);
  });

  it("never exceeds the event's maximum participants", async () => {
    await EventSettings.updateOne({ _id: eventId }, { $set: { maximumParticipants: 3 } });
    const res = await Promise.allSettled(Array.from({ length: 8 }, () => signUp([])));
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    expect((await EventSettings.findById(eventId).lean())!.reservedCount).toBe(3);
  });

  it("prevents a second active registration for the same participant", async () => {
    const { participant } = await signUp(["hack"]);
    await expect(withTransaction((s) => createRegistration({ participantId: participant._id, segmentSlugs: [], submit: true }, admin, s))).rejects.toMatchObject({ status: 409 });
  });
});

describe("state machine", () => {
  it("cannot confirm before the email is verified, then confirms and approves segments", async () => {
    const { participant } = await signUp(["hack"]);
    const reg = (await Registration.findOne({ participantId: participant._id }).lean())!;
    await expect(applyAction(String(reg._id), "approve", undefined, admin)).rejects.toThrow(/email is not verified/);
    await (await import("@/server/models")).User.updateOne({ _id: participant.userId }, { $set: { emailVerifiedAt: new Date() } });
    const done = await applyAction(String(reg._id), "approve", undefined, admin);
    expect(done.registrationStatus).toBe("confirmed");
    expect(await SegmentRegistration.countDocuments({ registrationId: reg._id, status: "approved" })).toBe(1);
    expect(await Outbox.countDocuments({ "payload.template": "registrationConfirmed" })).toBe(1);
    await expect(applyAction(String(reg._id), "approve", undefined, admin)).rejects.toMatchObject({ status: 409 });
  });

  it("auto-confirms on email verification when manual approval is off", async () => {
    await EventSettings.updateOne({ _id: eventId }, { $set: { manualApprovalRequired: false } });
    const { participant } = await signUp(["hack"]);
    const job = await Outbox.findOne({ "payload.template": "verifyEmail" }).lean();
    await verifyEmail(new URL((job!.payload as { vars: { url: string } }).vars.url).searchParams.get("token")!);
    expect((await Registration.findOne({ participantId: participant._id }).lean())!.registrationStatus).toBe("confirmed");
  });

  it("correction request → participant resubmits → back to pending review", async () => {
    const { participant } = await signUp(["hack"], { verified: true });
    const id = String((await Registration.findOne({ participantId: participant._id }).lean())!._id);
    await expect(applyAction(id, "requestCorrection", undefined, admin)).rejects.toMatchObject({ status: 422 });
    await applyAction(id, "requestCorrection", "Student ID looks wrong", admin);
    await expect(applyAction(id, "approve", undefined, admin)).rejects.toThrow(/correction is outstanding/);
    const r = await withTransaction((s) => submitRegistration(id, admin, s));
    expect(r.verificationStatus).toBe("pending");
    expect((await applyAction(id, "approve", undefined, admin)).registrationStatus).toBe("confirmed");
  });

  it("reject and cancel release every seat but keep the record", async () => {
    const a = await signUp(["hack", "ctf"], { verified: true });
    const b = await signUp(["hack"], { verified: true });
    const ra = String((await Registration.findOne({ participantId: a.participant._id }).lean())!._id);
    const rb = String((await Registration.findOne({ participantId: b.participant._id }).lean())!._id);
    await applyAction(ra, "reject", "Not eligible", admin);
    await applyAction(rb, "approve", undefined, admin);
    await withTransaction((s) => cancelRegistration(rb, "Cannot attend", admin, s));
    expect((await EventSettings.findById(eventId).lean())!.reservedCount).toBe(0);
    expect((await Segment.findOne({ slug: "hack" }).lean())!.reservedCount).toBe(0);
    expect(await Registration.countDocuments()).toBe(2);
    expect((await Registration.findById(rb).lean())!.statusHistory.map((h) => h.to)).toEqual(["pending", "confirmed", "cancelled"]);
  });

  it("withdraw and re-join a segment reuses the record without double counting", async () => {
    const { participant } = await signUp(["hack"]);
    const pid = String(participant._id);
    await withTransaction((s) => withdrawFromSegment(pid, "hack", null, admin, s));
    await withTransaction((s) => registerForSegment(pid, "hack", admin, s));
    await expect(withTransaction((s) => registerForSegment(pid, "hack", admin, s))).rejects.toMatchObject({ status: 409 });
    expect(await SegmentRegistration.countDocuments({ participantId: pid })).toBe(1);
    expect((await Segment.findOne({ slug: "hack" }).lean())!.reservedCount).toBe(1);
  });

  it("releases expired unpaid reservations", async () => {
    await EventSettings.updateOne({ _id: eventId }, { $set: { paymentRequired: true, feeConfiguration: { byCategory: { student: 100 } } } });
    const { participant } = await signUp(["hack"]);
    await Registration.updateOne({ participantId: participant._id }, { $set: { reservationExpiresAt: new Date(Date.now() - 1000) } });
    expect(await releaseExpiredReservations()).toEqual({ released: 1 });
    expect((await Registration.findOne({ participantId: participant._id }).lean())!.registrationStatus).toBe("cancelled");
    expect((await EventSettings.findById(eventId).lean())!.reservedCount).toBe(0);
  });
});

describe("admin listing and bulk actions", () => {
  it("filters, searches safely and reports per-record bulk outcomes", async () => {
    const a = await signUp(["hack"], { verified: true });
    await signUp(["ctf"]);
    const all = await listRegistrations(new URLSearchParams());
    expect(all.meta.total).toBe(2);
    expect((await listRegistrations(new URLSearchParams({ segment: "hack" }))).rows).toHaveLength(1);
    expect((await listRegistrations(new URLSearchParams({ q: a.participant.fullName }))).rows[0].participant.fullName).toBe(a.participant.fullName);
    expect((await listRegistrations(new URLSearchParams({ q: ".*" }))).meta.total).toBe(0); // regex is escaped
    await expect(listRegistrations(new URLSearchParams({ sort: "passwordHash" }))).rejects.toMatchObject({ name: "ZodError" });

    const ids = all.rows.map((r: { _id: unknown }) => String(r._id));
    const out = await bulkAction(ids, "approve", undefined, admin);
    expect(out.succeeded).toBe(1); // the unverified one fails
    expect(out.results.find((r) => !r.ok)!.error!.message).toMatch(/email is not verified/);
  });
});

describe("access control", () => {
  it("participants cannot see another participant's registration; staff with registration.read can", async () => {
    const a = await signUp(["hack"]);
    const b = await signUp(["ctf"]);
    const regB = String((await Registration.findOne({ participantId: b.participant._id }).lean())!._id);
    await expect(loadRegistrationFor(actorFor(a.userId), regB)).rejects.toMatchObject({ status: 404 });
    await expect(loadRegistrationFor(actorFor(a.userId, ["registrationManager"]), regB)).resolves.toBeTruthy();
    await expect(loadRegistrationFor(actorFor(a.userId, ["registrationManager"]), regB, { ownerOnly: true })).rejects.toMatchObject({ status: 404 });
    await expect(loadRegistrationFor(actorFor(a.userId, ["financeManager"]), regB, { ownerOnly: true })).rejects.toMatchObject({ status: 404 });
  });

  it("locks identity fields after verification but allows contact updates", async () => {
    const { participant, userId } = await signUp(["hack"], { verified: true });
    await updateMyProfile(userId, { fullName: "Corrected Name" }, "r");
    await applyAction(String((await Registration.findOne({ participantId: participant._id }).lean())!._id), "approve", undefined, admin);
    await expect(updateMyProfile(userId, { fullName: "Someone Else" }, "r")).rejects.toMatchObject({ status: 409 });
    const p = await updateMyProfile(userId, { phone: "01712345678", dietaryPreference: "vegetarian" }, "r");
    expect(p.phone).toBe("01712345678");
  });
});

describe("no segment chosen", () => {
  it("signs the participant up for the open, free segments with room, at the base fee", async () => {
    await resetDb();
    const ev = await seedEvent({ paymentRequired: true, feeConfiguration: { currency: "BDT", byCategory: { student: 50000 } } });
    await seedSegment(ev._id, "concert", { feeMinorUnits: 0 });
    await seedSegment(ev._id, "full", { feeMinorUnits: 0, participantCapacity: 1, reservedCount: 1 });
    await seedSegment(ev._id, "closed", { feeMinorUnits: 0, lifecycleStatus: "upcoming" });
    await seedSegment(ev._id, "paid", { feeMinorUnits: 20000 });
    await seedSegment(ev._id, "undecided");
    const { participant } = await signUp([]);
    const reg = await Registration.findOne({ participantId: participant._id }).lean();
    const joined = await SegmentRegistration.find({ participantId: participant._id }).lean();
    const concert = await Segment.findOne({ slug: "concert" }).lean();
    expect(joined.map((x) => String(x.segmentId))).toEqual([String(concert!._id)]);
    expect(reg!.selectedSegmentIds.map(String)).toEqual([String(concert!._id)]);
    expect(reg!.feeSnapshot).toMatchObject({ amountMinorUnits: 50000 });

    // Competing adds to the free ones, it doesn't replace them.
    const b = await signUp(["paid"]);
    const regB = await Registration.findOne({ participantId: b.participant._id }).lean();
    const paid = await Segment.findOne({ slug: "paid" }).lean();
    expect(regB!.selectedSegmentIds.map(String).sort()).toEqual([String(concert!._id), String(paid!._id)].sort());
    expect(regB!.feeSnapshot).toMatchObject({ amountMinorUnits: 70000 });
  });
});
