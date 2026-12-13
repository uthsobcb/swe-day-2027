import { formatReference } from "@/server/utils/identifiers";
import { beforeEach, describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { AuditLog, Outbox, Participant, Payment, Registration, RoleAssignment, Segment, SubmissionForm, Ticket, User } from "@/server/models";
import { getMe } from "@/server/modules/auth/auth.service";
import { getParticipantDetailAdmin } from "@/server/modules/registration/admin-registration.service";
import { addParticipantNote, setAccountStatus } from "@/server/modules/participant/participant-admin.service";
import { decidePayment, submitEvidence } from "@/server/modules/payment/payment.service";
import { createSegment, duplicateSegment, listSegmentsAdmin, updateSegment } from "@/server/modules/segment/segment-admin.service";
import { addRole, inviteStaff, listStaff, revokeAccess, revokeRole } from "@/server/modules/staff/staff.service";
import { resetDb } from "./db";
import { seedEvent, seedSegment, signUp } from "./fixtures";
import { actor } from "./helpers";

let eventId: Types.ObjectId;
let hackId: string;
const eventAdmin = () => actor(undefined, [{ role: "eventAdmin" }]);
const coordinator = () => actor(undefined, [{ role: "segmentCoordinator", segmentIds: [hackId] }]);

beforeEach(async () => {
  await resetDb();
  eventId = (await seedEvent())._id;
  hackId = String((await seedSegment(eventId, "hack", { participationType: "team", submissionsOpen: true, participantCapacity: 10 }))._id);
  await seedSegment(eventId, "draft-one", { publicationStatus: "draft", lifecycleStatus: "draft" });
});

describe("segment administration", () => {
  it("scopes the list, and only segment.create holders create (unpublished, closed)", async () => {
    expect((await listSegmentsAdmin(coordinator())).map((s) => s.slug)).toEqual(["hack"]);
    expect((await listSegmentsAdmin(eventAdmin())).map((s) => s.slug)).toEqual(["hack", "draft-one"]);
    const input = { slug: "new-one", name: "New one", shortName: "", category: "tech", accentColor: "blue", description: "", workflow: "project" as const, teamBased: true, capacity: null };
    await expect(createSegment(coordinator(), input, "req")).rejects.toMatchObject({ status: 403 });
    const seg = await createSegment(eventAdmin(), input, "req");
    expect(seg).toMatchObject({ slug: "new-one", publicationStatus: "draft", participationType: "team", team: { maximumSize: null }, registration: { state: "notOpen" } });
    // Duplicate slug: the unique index answers (the route maps E11000 to 409).
    await expect(createSegment(eventAdmin(), input, "req")).rejects.toMatchObject({ code: 11000 });
  });

  it("coordinators edit settings with a reason but can't publish; no-op saves change nothing", async () => {
    await expect(updateSegment(coordinator(), "hack", { capacity: 20 }, null, "req")).rejects.toMatchObject({ status: 422 });
    await updateSegment(coordinator(), "hack", { capacity: 20, teamMax: 4 }, "More room", "req");
    expect(await Segment.findById(hackId).lean()).toMatchObject({ participantCapacity: 20, maximumTeamSize: 4 });
    await expect(updateSegment(coordinator(), "hack", { published: false }, null, "req")).rejects.toMatchObject({ status: 403 });
    await expect(updateSegment(coordinator(), "draft-one", { capacity: 5 }, "x y z", "req")).rejects.toMatchObject({ status: 404 });

    const before = await AuditLog.countDocuments({ action: "segment.update" });
    const same = await updateSegment(coordinator(), "hack", { capacity: 20, registration: "open", coordinatorIds: [] }, null, "req");
    expect(same.registration.capacity).toBe(20);
    expect(await AuditLog.countDocuments({ action: "segment.update" })).toBe(before);
    await expect(updateSegment(coordinator(), "hack", { coordinatorIds: [String(new Types.ObjectId())] }, "x y z", "req")).rejects.toMatchObject({ status: 422 });
  });

  it("guards capacity and deadlines; closing submissions ends the window now", async () => {
    await Segment.updateOne({ _id: hackId }, { $set: { reservedCount: 6 } });
    await expect(updateSegment(eventAdmin(), "hack", { capacity: 5 }, "shrink", "req")).rejects.toMatchObject({ status: 409 });
    await updateSegment(eventAdmin(), "hack", { registrationDeadline: new Date(Date.now() - 60_000).toISOString() }, "moved", "req");
    await updateSegment(eventAdmin(), "hack", { registration: "closed" }, "full", "req");
    await expect(updateSegment(eventAdmin(), "hack", { registration: "open" }, "reopen", "req")).rejects.toMatchObject({ status: 409 });

    const closed = await updateSegment(eventAdmin(), "hack", { submissions: "closed" }, "deadline", "req");
    expect(closed.submissions.state).toBe("closed");
    const seg = (await Segment.findById(hackId).lean())!;
    expect(seg.submissionsOpen).toBe(false);
    expect(seg.submissionClosesAt!.getTime()).toBeLessThanOrEqual(Date.now());

    await updateSegment(eventAdmin(), "hack", { archived: true }, "done", "req");
    expect(await Segment.findById(hackId).lean()).toMatchObject({ lifecycleStatus: "archived", publicationStatus: "draft" });
    await expect(updateSegment(eventAdmin(), "hack", { published: true }, null, "req")).rejects.toMatchObject({ status: 409 });
  });

  it("duplicates configuration and the form as a fresh draft", async () => {
    await SubmissionForm.create({ eventId, segmentId: hackId, status: "published", fields: [{ id: "repo", type: "repo_url", label: "Repo", required: true }] });
    const copy = await duplicateSegment(eventAdmin(), "hack", "req");
    expect(copy).toMatchObject({ slug: "hack-copy", publicationStatus: "draft", participationType: "team", registration: { capacity: 10, remaining: 10 } });
    const form = (await SubmissionForm.findOne({ segmentId: copy.id }).lean())!;
    expect(form).toMatchObject({ status: "draft", fields: [{ id: "repo" }] });
    expect((await duplicateSegment(eventAdmin(), "hack", "req")).slug).toBe("hack-copy-2");
  });
});

describe("participant administration", () => {
  it("suspends (ending sessions) and reactivates; staff accounts and yourself are off limits", async () => {
    const p = await signUp(["hack"], { verified: true });
    const manager = actor(undefined, [{ role: "registrationManager" }]);
    await expect(setAccountStatus(coordinator(), String(p.participant._id), "suspended", "spam", "req")).rejects.toMatchObject({ status: 403 });
    await setAccountStatus(manager, String(p.participant._id), "suspended", "Duplicate account", "req");
    expect(await User.findById(p.userId).lean()).toMatchObject({ accountStatus: "suspended", sessionVersion: 1 });
    await expect(setAccountStatus(manager, String(p.participant._id), "suspended", "again", "req")).rejects.toMatchObject({ status: 409 });
    await setAccountStatus(manager, String(p.participant._id), "active", "Resolved", "req");
    expect((await User.findById(p.userId).lean())!.accountStatus).toBe("active");

    await RoleAssignment.create({ userId: p.userId, role: "judge", segmentIds: [hackId] });
    await expect(setAccountStatus(manager, String(p.participant._id), "suspended", "x y z", "req")).rejects.toMatchObject({ status: 403 });
    await expect(setAccountStatus(actor(p.userId, [{ role: "registrationManager" }]), String(p.participant._id), "suspended", "x y z", "req")).rejects.toMatchObject({ status: 403 });
  });

  it("keeps staff notes out of the participant's own data", async () => {
    const p = await signUp(["hack"]);
    await addParticipantNote(actor(undefined, [{ role: "registrationManager" }]), String(p.participant._id), "Called about ID mismatch", "req");
    expect((await getMe(p.userId)).participant).not.toHaveProperty("staffNotes");
    expect(await Participant.findById(p.participant._id).lean()).not.toHaveProperty("staffNotes");
    const detail = await getParticipantDetailAdmin(String(p.participant._id));
    expect(detail.notes).toEqual([expect.objectContaining({ text: "Called about ID mismatch" })]);
    expect(detail.participant).not.toHaveProperty("staffNotes");
    expect((await AuditLog.findOne({ action: "participant.note" }).lean())!.newState).toBeNull();
  });
});

describe("payments", () => {
  beforeEach(async () => {
    await resetDb();
    // A fictional fee for this test only; real fees are configured by organizers.
    eventId = (await seedEvent({ paymentRequired: true, manualApprovalRequired: false, emailVerificationRequired: false, paymentAccounts: [{ key: "bank", provider: "Bank transfer", accountType: "bank", accountNumber: "0000-TEST-01" }, { key: "bank2", provider: "Bank", accountType: "bank", accountNumber: "0000-TEST-02" }, { key: "wallet", provider: "Mobile wallet", accountType: "personal", accountNumber: "0000-TEST-03" }], feeConfiguration: { currency: "BDT", byCategory: { student: 20_000 } } }))._id;
  });
  const finance = () => actor(undefined, [{ role: "financeManager" }]);

  it("creates a server-priced payment; evidence never confirms; verification confirms and issues the ticket", async () => {
    const p = await signUp([]);
    const pay = (await Payment.findOne({ participantId: p.participant._id }).lean())!;
    expect(pay).toMatchObject({ amountMinorUnits: 20_000, status: "pending", paymentReference: formatReference("payment", 1) });

    await submitEvidence(p.participant._id, String(pay._id), { method: "Bank transfer", transactionId: "TRX-123456" }, String(p.userId), "req");
    expect(await Registration.findById(pay.registrationId).lean()).toMatchObject({ registrationStatus: "pending", paymentStatus: "pending", reservationExpiresAt: null });

    const other = await signUp([]);
    const otherPay = (await Payment.findOne({ participantId: other.participant._id }).lean())!;
    await expect(submitEvidence(other.participant._id, String(otherPay._id), { method: "Bank", transactionId: "TRX-123456" }, String(other.userId), "req")).rejects.toMatchObject({ status: 409 });
    await expect(submitEvidence(other.participant._id, String(pay._id), { method: "Bank", transactionId: "TRX-999999" }, String(other.userId), "req")).rejects.toMatchObject({ status: 404 });

    await expect(decidePayment(actor(p.userId, [{ role: "financeManager" }]), String(pay._id), "verify", null, "req")).rejects.toMatchObject({ status: 403 });
    await expect(decidePayment(coordinator(), String(pay._id), "verify", null, "req")).rejects.toMatchObject({ status: 403 });
    await decidePayment(finance(), String(pay._id), "verify", null, "req");
    expect(await Registration.findById(pay.registrationId).lean()).toMatchObject({ registrationStatus: "confirmed", paymentStatus: "verified" });
    expect(await Ticket.countDocuments({ registrationId: pay.registrationId })).toBe(1);
    await expect(decidePayment(finance(), String(pay._id), "refund", "Cancelled", "req")).rejects.toMatchObject({ status: 409 });
  });

  it("rejects, lets the participant resubmit, and waives", async () => {
    const p = await signUp([]);
    const id = String((await Payment.findOne({ participantId: p.participant._id }).lean())!._id);
    await decidePayment(finance(), id, "reject", "No matching transfer", "req");
    expect((await Registration.findOne({ participantId: p.participant._id }).lean())!.paymentStatus).toBe("rejected");
    await submitEvidence(p.participant._id, id, { method: "Mobile wallet", transactionId: "ABC123XYZ" }, String(p.userId), "req");
    expect(await Payment.findById(id).lean()).toMatchObject({ status: "pending", rejectionReason: null });
    await decidePayment(finance(), id, "waive", "Faculty guest", "req");
    expect(await Registration.findOne({ participantId: p.participant._id }).lean()).toMatchObject({ registrationStatus: "confirmed", paymentStatus: "waived" });
    expect(await AuditLog.countDocuments({ resourceType: "Payment" })).toBe(3);
  });
});

describe("staff", () => {
  const superAdmin = (id = new Types.ObjectId()) => actor(id, [{ role: "superAdmin" }]);

  it("invites by email with an activation link; scoped roles need a scope", async () => {
    const admin = superAdmin();
    await expect(inviteStaff(admin, { name: "Coord", email: "c@example.com", role: "segmentCoordinator", segments: [], checkpoints: [], permissions: [], expiresAt: null }, "req")).rejects.toMatchObject({ status: 422 });
    await expect(inviteStaff(admin, { name: "Coord", email: "c@example.com", role: "segmentCoordinator", segments: ["nope"], checkpoints: [], permissions: [], expiresAt: null }, "req")).rejects.toMatchObject({ status: 422 });
    const s = await inviteStaff(admin, { name: "Coord", email: "c@example.com", role: "segmentCoordinator", segments: ["hack"], checkpoints: [], permissions: [], expiresAt: null }, "req");
    expect(s).toMatchObject({ accountStatus: "pendingVerification", primaryRole: "segmentCoordinator", assignments: [{ role: "segmentCoordinator", segments: [{ slug: "hack" }] }] });
    expect(await Outbox.countDocuments({ "payload.template": "setPassword", "payload.to": "c@example.com" })).toBe(1);
    expect((await listStaff(admin)).map((u) => u.email)).toEqual(["c@example.com"]);
    expect((await listSegmentsAdmin(actor(s.id, [{ role: "segmentCoordinator", segmentIds: [hackId] }]))).map((x) => x.coordinatorIds)).toEqual([[s.id]]);
  });

  it("prevents escalation and self-changes; replace swaps roles", async () => {
    const p = await signUp([]);
    // A registration manager given staff.manage as an extra permission still can't grant beyond what they hold.
    const limited = actor(undefined, [{ role: "registrationManager" }]);
    limited.grants.push({ permission: "staff.manage", segmentIds: null, checkpointIds: null });
    const grant = { segments: [], checkpoints: [], permissions: [], expiresAt: null, replace: false };
    await expect(addRole(limited, String(p.userId), { ...grant, role: "eventAdmin" }, "req")).rejects.toMatchObject({ status: 403 });
    await expect(addRole(limited, String(p.userId), { ...grant, role: "financeManager" }, "req")).rejects.toMatchObject({ status: 403 });
    await expect(addRole(eventAdmin(), String(p.userId), { ...grant, role: "judge", segments: ["hack"] }, "req")).rejects.toMatchObject({ status: 403 });

    const admin = superAdmin();
    await expect(addRole(admin, admin.userId, { ...grant, role: "judge", segments: ["hack"] }, "req")).rejects.toMatchObject({ status: 403 });
    await addRole(admin, String(p.userId), { ...grant, role: "judge", segments: ["hack"] }, "req");
    const swapped = await addRole(admin, String(p.userId), { ...grant, role: "checkInVolunteer", checkpoints: [], replace: true }, "req").catch((e) => e);
    expect(swapped).toMatchObject({ status: 422 });
    const s = await addRole(admin, String(p.userId), { ...grant, role: "contentManager", replace: true }, "req");
    expect(s.assignments.map((a) => a.role)).toEqual(["contentManager"]);
    const removed = await revokeRole(admin, String(p.userId), s.assignments[0].id, "Left the team", "req");
    expect(removed?.assignments).toEqual([]);
    expect((await User.findById(p.userId).lean())!.primaryRole).toBe("participant");
  });

  it("never leaves zero super administrators, even when two revoke each other at once", async () => {
    const [a, b] = await User.create([
      { name: "A", email: "a@example.com", normalizedEmail: "a@example.com", accountStatus: "active" },
      { name: "B", email: "b@example.com", normalizedEmail: "b@example.com", accountStatus: "active" },
    ]);
    await RoleAssignment.create([{ userId: a._id, role: "superAdmin" }, { userId: b._id, role: "superAdmin" }]);
    const results = await Promise.allSettled([revokeAccess(superAdmin(a._id), String(b._id), "rotation", "req"), revokeAccess(superAdmin(b._id), String(a._id), "rotation", "req")]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { status: 409 } });
    expect(await RoleAssignment.countDocuments({ role: "superAdmin", revokedAt: null })).toBe(1);
  });
});
