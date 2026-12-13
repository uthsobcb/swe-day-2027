import { Types } from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Payment, Registration, RoleAssignment, Submission, Team, Ticket, User } from "@/server/models";
import { withTransaction } from "@/server/database/transaction";
import { confirmRegistration } from "@/server/modules/registration/registration.service";
import { decidePayment } from "@/server/modules/payment/payment.service";
import { publishForm, saveDraft, saveFormDraft, submit } from "@/server/modules/submission/submission.service";
import { createTeam, inviteMember, joinByCode, respondToInvitation } from "@/server/modules/team/team.service";
import { saveRubricDraft } from "@/server/modules/judging/judging.service";
import { getActor } from "@/server/security/authentication";
import { resetDb } from "./db";
import { seedEvent, seedSegment, signUp } from "./fixtures";
import { actor, ref } from "./helpers";

// getActor() reads the Auth.js session; here the session is whatever the test sets.
const session: { current: { user: { id: string }; sv: number } | null } = { current: null };
vi.mock("next-auth", () => ({
  default: () => ({ handlers: {}, auth: async () => session.current, signIn: async () => {}, signOut: async () => {} }),
  CredentialsSignin: class extends Error {},
}));

const staffRef = () => ({ userId: new Types.ObjectId().toHexString(), role: "eventAdmin" });
const settled = (r: PromiseSettledResult<unknown>[]) => ({ ok: r.filter((x) => x.status === "fulfilled").length, failed: r.filter((x) => x.status === "rejected").length });

let eventId: Types.ObjectId;
beforeEach(async () => {
  await resetDb();
  session.current = null;
});

describe("concurrency", () => {
  it("confirming one registration from several requests issues exactly one ticket", async () => {
    eventId = (await seedEvent())._id;
    const p = await signUp([], { verified: true });
    const reg = (await Registration.findOne({ participantId: p.participant._id }).lean())!;
    const r = await Promise.allSettled(Array.from({ length: 4 }, () => withTransaction((s) => confirmRegistration(reg._id, staffRef(), s))));
    expect(settled(r)).toEqual({ ok: 1, failed: 3 });
    expect(await Ticket.countDocuments({ registrationId: reg._id })).toBe(1);
  });

  it("two staff verifying the same payment at once: one verification, one ticket", async () => {
    eventId = (await seedEvent({ paymentRequired: true, manualApprovalRequired: false, emailVerificationRequired: false, feeConfiguration: { currency: "BDT", byCategory: { student: 20_000 } } }))._id;
    const p = await signUp([]);
    const pay = (await Payment.findOne({ participantId: p.participant._id }).lean())!;
    const finance = () => actor(undefined, [{ role: "financeManager" }]);
    const r = await Promise.allSettled([1, 2, 3].map(() => decidePayment(finance(), String(pay._id), "verify", null, "req")));
    expect(settled(r)).toEqual({ ok: 1, failed: 2 });
    expect((await Payment.findById(pay._id).lean())!.statusHistory.filter((h) => h.to === "verified")).toHaveLength(1);
    expect(await Ticket.countDocuments({ participantId: p.participant._id })).toBe(1);
  });

  it("several final-submission requests for one project record one submitted version", async () => {
    eventId = (await seedEvent())._id;
    const solo = await seedSegment(eventId, "solo", { participationType: "individual", submissionsOpen: true });
    const coord = actor(undefined, [{ role: "segmentCoordinator", segmentIds: [String(solo._id)] }]);
    await saveFormDraft(coord, "solo", [{ id: "project_name", type: "short_text", label: "Project", required: true }], "req");
    await publishForm(coord, "solo", "req");
    const p = await signUp(["solo"]);
    const id = await saveDraft(p.participant._id, { segment: "solo", answers: { project_name: "Rover" } }, ref(p.userId));
    const copy = (await Submission.findById(id).lean())!;
    const r = await Promise.allSettled([1, 2, 3].map(() => submit(copy, p.participant._id, ref(p.userId))));
    expect(settled(r).ok).toBe(1);
    expect((await Submission.findById(id).lean())!.versions.filter((v) => v.kind === "submitted")).toHaveLength(1);
  });

  it("an invitation acceptance and a join-code join racing for the last team slot: one wins", async () => {
    eventId = (await seedEvent())._id;
    await seedSegment(eventId, "hack", { participationType: "team", maximumTeamSize: 2 });
    const leader = await signUp(["hack"]);
    const teamId = await createTeam(leader.participant._id, { segment: "hack", name: "Byte Club", description: "" }, ref(leader.userId));
    const team = (await Team.findById(teamId).lean())!;
    const [x, y] = [await signUp(["hack"]), await signUp(["hack"])];
    const inv = await inviteMember(team, leader.participant._id, x.email, ref(leader.userId));
    // The pending invitation holds the slot, so the join is refused even before the race.
    const r = await Promise.allSettled([respondToInvitation(x.participant._id, inv.id, true, ref(x.userId)), joinByCode(y.participant._id, team.joinCode!, ref(y.userId))]);
    expect(settled(r)).toEqual({ ok: 1, failed: 1 });
    expect((await Team.findById(teamId).lean())!.members).toHaveLength(2);
  });
});

describe("authorization", () => {
  it("a revoked role or bumped session stops privileged calls on the next request", async () => {
    await seedEvent();
    const u = await User.create({ name: "Fin", email: "fin@example.com", normalizedEmail: "fin@example.com", accountStatus: "active", sessionVersion: 1 });
    const role = await RoleAssignment.create({ userId: u._id, role: "financeManager" });
    session.current = { user: { id: String(u._id) }, sv: 1 };
    expect((await getActor())!.roles).toEqual(["financeManager"]);
    await RoleAssignment.updateOne({ _id: role._id }, { $set: { revokedAt: new Date() } });
    expect((await getActor())!.roles).toEqual([]);
    await User.updateOne({ _id: u._id }, { $inc: { sessionVersion: 1 } });
    expect(await getActor()).toBeNull();
    await User.updateOne({ _id: u._id }, { $set: { accountStatus: "suspended", sessionVersion: 1 } });
    expect(await getActor()).toBeNull();
  });

  it("judges cannot change rubrics, even in their own segment", async () => {
    eventId = (await seedEvent())._id;
    const seg = await seedSegment(eventId, "solo");
    const judge = actor(undefined, [{ role: "judge", segmentIds: [String(seg._id)] }]);
    await expect(saveRubricDraft(judge, "solo", [], "req")).rejects.toMatchObject({ status: 403 });
  });

  it("a participant cannot edit another team's or person's submission", async () => {
    eventId = (await seedEvent())._id;
    const solo = await seedSegment(eventId, "solo", { participationType: "individual", submissionsOpen: true });
    const coord = actor(undefined, [{ role: "segmentCoordinator", segmentIds: [String(solo._id)] }]);
    await saveFormDraft(coord, "solo", [{ id: "project_name", type: "short_text", label: "Project", required: true }], "req");
    await publishForm(coord, "solo", "req");
    const [a, b] = [await signUp(["solo"]), await signUp(["solo"])];
    const id = await saveDraft(a.participant._id, { segment: "solo", answers: { project_name: "A's" } }, ref(a.userId));
    // b saving to "solo" only ever touches b's own submission.
    const other = await saveDraft(b.participant._id, { segment: "solo", answers: { project_name: "B's" } }, ref(b.userId));
    expect(String(other)).not.toBe(String(id));
    await expect(submit((await Submission.findById(id).lean())!, b.participant._id, ref(b.userId))).rejects.toMatchObject({ status: 404 });
    expect((await Submission.findById(id).lean())!).toMatchObject({ status: "draft", title: expect.not.stringContaining("B") });
  });
});
