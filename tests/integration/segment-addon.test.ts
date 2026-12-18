import { beforeEach, describe, expect, it } from "vitest";
import { Payment, Registration, SegmentRegistration } from "@/server/models";
import { withTransaction } from "@/server/database/transaction";
import { decidePayment, myPayments, submitEvidence } from "@/server/modules/payment/payment.service";
import { registerForSegment, withdrawFromSegment } from "@/server/modules/registration/registration.service";
import { resetDb } from "./db";
import { seedEvent, seedSegment, signUp } from "./fixtures";
import { actor } from "./helpers";

const finance = () => actor(undefined, [{ role: "financeManager" }]);
const as = (userId: string) => ({ userId, role: "participant", requestId: "r" });
let ctfId: string;

beforeEach(async () => {
  await resetDb();
  // Fictional fees for the test: 500 base, 200 per segment, one free segment.
  const ev = await seedEvent({ paymentRequired: true, manualApprovalRequired: false, emailVerificationRequired: false, paymentAccounts: [{ key: "bkash", provider: "bKash", accountType: "personal", accountNumber: "01700-000000" }], feeConfiguration: { currency: "BDT", byCategory: { student: 50_000 } } });
  await seedSegment(ev._id, "hack", { feeMinorUnits: 20_000 });
  ctfId = String((await seedSegment(ev._id, "ctf", { feeMinorUnits: 20_000 }))._id);
  await seedSegment(ev._id, "talks", { feeMinorUnits: 0 });
});

/** Signs up for hack, pays 700, gets verified, so the registration is confirmed. */
async function confirmed() {
  const p = await signUp(["hack"], { verified: true });
  const base = (await Payment.findOne({ participantId: p.participant._id }).lean())!;
  expect(base.amountMinorUnits).toBe(70_000);
  await submitEvidence(p.participant._id, String(base._id), { method: "bKash", transactionId: `TXN-BASE-${base._id.toString().slice(-6)}` }, p.userId, "r");
  await decidePayment(finance(), String(base._id), "verify", null, "r");
  expect((await Registration.findOne({ participantId: p.participant._id }).lean())!.registrationStatus).toBe("confirmed");
  return p;
}

describe("segments added after registration", () => {
  it("charges the segment fee and holds approval until that payment is verified", async () => {
    const p = await confirmed();
    const pid = String(p.participant._id);
    const sr = await withTransaction((s) => registerForSegment(pid, "ctf", as(p.userId), s));
    expect(sr.payment).toMatchObject({ amountMinorUnits: 20_000 });
    expect(sr.status).toBe("pending"); // not auto-approved while unpaid

    const mine = await myPayments(p.participant._id);
    expect(mine.map((x) => [x.purpose, x.amountMinorUnits, x.status])).toEqual([["Registration fee", 70_000, "verified"], ["CTF", 20_000, "pending"]]);

    const addon = mine[1];
    await submitEvidence(p.participant._id, addon.id, { method: "bKash", transactionId: "TXN-ADDON-1" }, p.userId, "r");
    await decidePayment(finance(), addon.id, "verify", null, "r");
    expect((await SegmentRegistration.findOne({ participantId: pid, segmentId: ctfId }).lean())!.status).toBe("approved");
    // The registration, its base payment and ticket are untouched by the add-on.
    expect((await Registration.findOne({ participantId: pid }).lean())).toMatchObject({ registrationStatus: "confirmed", paymentStatus: "verified" });
  });

  it("free segments cost nothing; withdrawing cancels an unpaid add-on and re-joining charges again", async () => {
    const p = await confirmed();
    const pid = String(p.participant._id);
    // Already included with the registration, so leave it first.
    await withTransaction((s) => withdrawFromSegment(pid, "talks", null, as(p.userId), s));
    const free = await withTransaction((s) => registerForSegment(pid, "talks", as(p.userId), s));
    expect(free).toMatchObject({ payment: null, status: "approved" });

    await withTransaction((s) => registerForSegment(pid, "ctf", as(p.userId), s));
    await withTransaction((s) => withdrawFromSegment(pid, "ctf", null, as(p.userId), s));
    expect((await Payment.findOne({ participantId: pid, segmentId: ctfId }).lean())!.status).toBe("cancelled");
    expect((await myPayments(p.participant._id)).length).toBe(1); // cancelled add-ons are hidden

    const again = await withTransaction((s) => registerForSegment(pid, "ctf", as(p.userId), s));
    expect(again.payment).toMatchObject({ amountMinorUnits: 20_000 });
    expect(await Payment.countDocuments({ participantId: pid, segmentId: ctfId })).toBe(1); // re-opened, not duplicated
    expect((await Payment.findOne({ participantId: pid, segmentId: ctfId }).lean())!.status).toBe("pending");
  });

  it("a paid add-on isn't charged twice after withdrawing and re-joining", async () => {
    const p = await confirmed();
    const pid = String(p.participant._id);
    const { payment } = await withTransaction((s) => registerForSegment(pid, "ctf", as(p.userId), s));
    await submitEvidence(p.participant._id, payment!.id, { method: "bKash", transactionId: "TXN-ADDON-2" }, p.userId, "r");
    await decidePayment(finance(), payment!.id, "verify", null, "r");
    await withTransaction((s) => withdrawFromSegment(pid, "ctf", null, as(p.userId), s));
    const again = await withTransaction((s) => registerForSegment(pid, "ctf", as(p.userId), s));
    expect(again).toMatchObject({ payment: null, status: "approved" });
  });
});
