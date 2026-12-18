import { beforeEach, describe, expect, it } from "vitest";
import { AuditLog, EventSettings, Payment, Registration } from "@/server/models";
import { registerAccount } from "@/server/modules/auth/auth.service";
import { registerSchema } from "@/server/modules/auth/auth.schemas";
import { paymentAccountsAdmin, paymentOptions, savePaymentAccounts, submitEvidence } from "@/server/modules/payment/payment.service";
import { paymentAccountsSchema } from "@/server/modules/payment/payment.schemas";
import { buildGrants } from "@/server/security/authorization";
import type { Actor } from "@/server/security/authentication";
import { resetDb } from "./db";
import { seedEvent, seedSegment, signUp } from "./fixtures";

const actor = (roles: Actor["roles"]): Actor => ({
  userId: "000000000000000000000009", name: "x", email: "x@example.com", primaryRole: roles[0] ?? "participant", accountStatus: "active", emailVerified: true, roles,
  grants: buildGrants(roles.map((role) => ({ role, segmentIds: [], checkpointIds: [], permissions: [] }))),
});
const bkash = { key: "bkash", provider: "bKash", accountType: "personal" as const, accountNumber: "01700-000000", accountName: "Test Treasurer", instructions: "Send Money", qrPayload: "00020101021153030505802BD6304ABCD", active: true };
const nagad = { ...bkash, key: "nagad", provider: "Nagad", active: false };
const profile = (n: number) => ({ fullName: `Payer ${n}`, studentId: `PAY-${n}-${Date.now()}`, university: "DIU", participantCategory: "student" as const });

let eventId: import("mongoose").Types.ObjectId;
beforeEach(async () => {
  await resetDb();
  eventId = (await seedEvent({ paymentRequired: true, feeConfiguration: { currency: "BDT", byCategory: { student: 50000 } } }))._id;
  await seedSegment(eventId, "hack");
});

describe("payment accounts", () => {
  it("only finance-capable staff manage them, and only active ones are public", async () => {
    await expect(savePaymentAccounts(actor([]), { paymentRequired: true, accounts: [bkash] }, "r")).rejects.toMatchObject({ status: 403 });
    await expect(paymentAccountsAdmin(actor(["registrationManager"]))).rejects.toMatchObject({ status: 403 });
    await savePaymentAccounts(actor(["financeManager"]), { paymentRequired: true, accounts: [bkash, nagad] }, "r");
    expect((await paymentAccountsAdmin(actor(["eventAdmin"]))).accounts).toHaveLength(2);
    await expect(savePaymentAccounts(actor(["financeManager"]), { paymentRequired: true, accounts: [nagad] }, "r")).rejects.toMatchObject({ status: 409 });
    const pub = await paymentOptions();
    expect(pub).toMatchObject({ paymentRequired: true, currency: "BDT" });
    expect(pub.accounts).toEqual([{ key: "bkash", provider: "bKash", accountType: "personal", accountNumber: "01700-000000", accountName: "Test Treasurer", instructions: "Send Money", qrPayload: bkash.qrPayload }]);
    expect(await AuditLog.countDocuments({ action: "payment.accounts" })).toBe(1);
  });

  it("rejects duplicate keys and malformed numbers", () => {
    expect(paymentAccountsSchema.safeParse({ paymentRequired: false, accounts: [bkash, bkash] }).success).toBe(false);
    expect(paymentAccountsSchema.safeParse({ paymentRequired: false, accounts: [{ ...bkash, accountNumber: "<script>" }] }).success).toBe(false);
    expect(paymentAccountsSchema.safeParse({ paymentRequired: false, accounts: [{ ...bkash, qrPayload: "https://evil.example" }] }).success).toBe(false);
    expect(paymentAccountsSchema.safeParse({ paymentRequired: false, accounts: [{ ...bkash, qrPayload: "" }] }).success).toBe(true);
  });
});

describe("paying during registration", () => {
  beforeEach(() => savePaymentAccounts(actor(["financeManager"]), { paymentRequired: true, accounts: [bkash, nagad] }, "r"));

  it("records the transfer for verification without marking it paid", async () => {
    const r = await registerAccount({ name: "A", email: "pay-a@example.com", password: "password-1", participant: profile(1), segments: ["hack"], payment: { method: "bkash", transactionId: "TXN-AAA111" } }, "r");
    const p = await Payment.findOne({ participantId: r.participantId }).lean();
    expect(p).toMatchObject({ method: "bKash", providerTransactionId: "TXN-AAA111", status: "pending", amountMinorUnits: 50000 });
    expect((await Registration.findOne({ participantId: r.participantId }).lean())?.paymentStatus).toBe("pending");
  });

  it("refuses an inactive method or a reused transaction ID, rolling the whole sign-up back", async () => {
    await expect(registerAccount({ name: "B", email: "pay-b@example.com", password: "password-1", participant: profile(2), segments: ["hack"], payment: { method: "Nagad", transactionId: "TXN-BBB222" } }, "r")).rejects.toMatchObject({ status: 422 });
    await registerAccount({ name: "C", email: "pay-c@example.com", password: "password-1", participant: profile(3), segments: ["hack"], payment: { method: "bKash", transactionId: "TXN-CCC333" } }, "r");
    await expect(registerAccount({ name: "D", email: "pay-d@example.com", password: "password-1", participant: profile(4), segments: ["hack"], payment: { method: "bKash", transactionId: "TXN-CCC333" } }, "r")).rejects.toMatchObject({ status: 409 });
    expect(await Registration.countDocuments()).toBe(1);
  });

  it("is refused when nothing is due, and the schema needs segments with a payment", async () => {
    await EventSettings.updateOne({ _id: eventId }, { $set: { paymentRequired: false } });
    await expect(registerAccount({ name: "E", email: "pay-e@example.com", password: "password-1", participant: profile(5), segments: ["hack"], payment: { method: "bKash", transactionId: "TXN-EEE555" } }, "r")).rejects.toMatchObject({ status: 422 });
    expect(registerSchema.safeParse({ name: "F", email: "f@example.com", password: "password-1", participant: profile(6), payment: { method: "bKash", transactionId: "TXN-FFF666" } }).success).toBe(false);
  });

  it("can still pay later from the portal", async () => {
    const s = await signUp(["hack"], { verified: true });
    const p = (await Payment.findOne({ participantId: s.participantId }).lean())!;
    await submitEvidence(s.participant._id, String(p._id), { method: "bKash", transactionId: "TXN-LATER1" }, s.userId, "r");
    expect((await Payment.findById(p._id).lean())?.providerTransactionId).toBe("TXN-LATER1");
  });
});
