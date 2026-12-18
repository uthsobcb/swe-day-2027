import "server-only";
import { Types, type ClientSession } from "mongoose";
import { withTransaction } from "@/server/database/transaction";
import { Participant } from "@/server/models/participant.model";
import { PAYMENT_STATUSES, Payment } from "@/server/models/payment.model";
import { Registration } from "@/server/models/registration.model";
import { Segment } from "@/server/models/segment.model";
import { SegmentRegistration } from "@/server/models/segment-registration.model";
import { audit } from "@/server/modules/audit/audit.service";
import { currentEvent } from "@/server/modules/event/event.service";
import { tryAutoConfirm } from "@/server/modules/registration/registration.service";
import type { Actor } from "@/server/security/authentication";
import { requirePermission } from "@/server/security/authorization";
import { conflict, forbidden, invalid, notFound } from "@/server/utils/errors";
import { EventSettings } from "@/server/models/event-settings.model";
import type { PaymentAccountInput } from "./payment.schemas";
import { escapeRegex, pagination } from "@/server/utils/pagination";
import { notify } from "@/server/modules/notification/notification.service";

type PaymentDoc = NonNullable<Awaited<ReturnType<typeof loadPayment>>>;
type Status = (typeof PAYMENT_STATUSES)[number];

const loadPayment = (id: string, session?: ClientSession) => (Types.ObjectId.isValid(id) ? Payment.findById(id).session(session ?? null).lean() : null);

export function paymentDto(p: PaymentDoc) {
  return {
    id: String(p._id), paymentReference: p.paymentReference, registrationId: String(p.registrationId), participantId: String(p.participantId), segmentId: p.segmentId ? String(p.segmentId) : null,
    provider: p.provider, method: p.method, amountMinorUnits: p.amountMinorUnits, currency: p.currency, providerTransactionId: p.providerTransactionId,
    status: p.status, verifiedAt: p.verifiedAt, rejectionReason: p.rejectionReason, refundedAmountMinorUnits: p.refundedAmountMinorUnits,
    statusHistory: p.statusHistory, createdAt: p.createdAt, updatedAt: p.updatedAt,
  };
}

/* ───────── participant ───────── */

/** What each payment is for: the registration fee, or a segment added later (by name). */
async function withPurpose<T extends { segmentId?: Types.ObjectId | null }>(rows: T[]) {
  const segs = await Segment.find({ _id: { $in: rows.map((r) => r.segmentId).filter(Boolean) } }).select("name slug").lean();
  return (r: T) => {
    const s = r.segmentId && segs.find((x) => x._id.equals(r.segmentId!));
    return s ? { purpose: s.name, segmentSlug: s.slug } : { purpose: "Registration fee", segmentSlug: null };
  };
}

export async function myPayments(participantId: Types.ObjectId) {
  const rows = await Payment.find({ participantId, status: { $ne: "cancelled" } }).sort({ createdAt: 1 }).lean();
  const purpose = await withPurpose(rows);
  return rows.map((p) => ({ ...paymentDto(p), ...purpose(p) }));
}

/* ───────── where to pay ───────── */

type Account = { key: string; provider: string; accountType: string; accountNumber: string; accountName: string; instructions: string; qrPayload?: string; active: boolean };
const accountsOf = (ev: { paymentAccounts?: unknown }) => ((ev.paymentAccounts ?? []) as Account[]).map(({ key, provider, accountType, accountNumber, accountName, instructions, qrPayload, active }) => ({ key, provider, accountType, accountNumber, accountName, instructions, qrPayload: qrPayload ?? "", active }));

/** Public: whether a fee is collected, and the active accounts to send it to. */
export async function paymentOptions() {
  const ev = await currentEvent();
  return { paymentRequired: !!ev.paymentRequired, currency: (ev.feeConfiguration as { currency?: string })?.currency ?? "BDT", accounts: accountsOf(ev).filter((a) => a.active).map(({ key, provider, accountType, accountNumber, accountName, instructions, qrPayload }) => ({ key, provider, accountType, accountNumber, accountName, instructions, qrPayload })) };
}

export async function paymentAccountsAdmin(actor: Actor | null) {
  requirePermission(actor, "payment.verify");
  const ev = await currentEvent();
  return { paymentRequired: !!ev.paymentRequired, accounts: accountsOf(ev) };
}

/** Replaces the list of payment accounts (finance staff and event admins). Audited with before and after. */
export async function savePaymentAccounts(actorOrNull: Actor | null, { paymentRequired, accounts }: { paymentRequired: boolean; accounts: PaymentAccountInput[] }, requestId: string) {
  const actor = requirePermission(actorOrNull, "payment.verify");
  return withTransaction(async (session) => {
    const ev = await currentEvent(session);
    if (paymentRequired && !accounts.some((a) => a.active)) throw conflict("Add at least one active payment number before collecting fees.");
    await EventSettings.updateOne({ _id: ev._id }, { $set: { paymentRequired, paymentAccounts: accounts } }, { session });
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: "payment.accounts", resourceType: "EventSettings", resourceId: String(ev._id), previousState: { paymentRequired: !!ev.paymentRequired, accounts: accountsOf(ev) }, newState: { paymentRequired, accounts }, requestId }, session);
    return { paymentRequired, accounts };
  });
}

/**
 * Records how the participant paid. That only queues the payment for finance staff: nothing here marks it
 * paid. The method must be one of the active accounts. Reporting also stops the unpaid seat hold from expiring.
 */
export async function recordEvidence(p: PaymentDoc, input: { method: string; transactionId: string }, actorUserId: string, requestId: string, session: ClientSession) {
  if (p.status !== "pending" && p.status !== "rejected") throw conflict(`This payment is already ${p.status}.`);
  const ev = await currentEvent(session);
  const active = accountsOf(ev).filter((a) => a.active);
  if (!active.length) throw conflict("Payment numbers haven't been published yet. Please pay later from your portal.");
  const account = active.find((a) => a.provider.toLowerCase() === input.method.trim().toLowerCase());
  if (!account) throw invalid("Choose one of the listed payment methods.", [{ path: "payment.method", message: "not an accepted method" }]);
  const now = new Date();
  const r = await Payment.updateOne(
    { _id: p._id, status: p.status },
    {
      $set: { method: account.provider, providerTransactionId: input.transactionId, status: "pending", rejectionReason: null },
      ...(p.status === "rejected" ? { $push: { statusHistory: { at: now, by: actorUserId, from: "rejected", to: "pending", reason: "Payment details resubmitted" } } } : {}),
    },
    { session },
  ).catch((e: { code?: number }) => {
    // One transfer can't pay for two registrations.
    throw e.code === 11000 ? conflict("This transaction ID was already used for another payment.", [{ path: "payment.transactionId", message: "already used" }]) : e;
  });
  if (!r.modifiedCount) throw conflict("The payment changed. Reload and try again.");
  if (!p.segmentId) await Registration.updateOne({ _id: p.registrationId, registrationStatus: "pending" }, { $set: { paymentStatus: "pending", reservationExpiresAt: null } }, { session });
  await audit({ actorId: actorUserId, actorRole: "participant", action: "payment.evidence", resourceType: "Payment", resourceId: String(p._id), newState: { method: account.provider, transactionId: input.transactionId }, requestId }, session);
}

export async function submitEvidence(participantId: Types.ObjectId, id: string, input: { method: string; transactionId: string }, actorUserId: string, requestId: string) {
  await withTransaction(async (session) => {
    const p = await loadPayment(id, session);
    if (!p || !p.participantId.equals(participantId)) throw notFound("Payment");
    await recordEvidence(p, input, actorUserId, requestId, session);
  });
}

/** During registration: attaches the reported transfer to the payment the registration just created. */
export async function evidenceForRegistration(registrationId: Types.ObjectId, input: { method: string; transactionId: string }, actorUserId: string, requestId: string, session: ClientSession) {
  const p = await Payment.findOne({ registrationId, segmentId: null }).session(session).lean();
  if (!p) throw invalid("No payment is due for this registration.", [{ path: "payment", message: "nothing to pay" }]);
  await recordEvidence(p, input, actorUserId, requestId, session);
}

/* ───────── staff ───────── */

export async function listPaymentsAdmin(actorOrNull: Actor | null, params: URLSearchParams) {
  requirePermission(actorOrNull, "payment.read");
  const ev = await currentEvent();
  const page = pagination(params, ["createdAt", "status"], "-createdAt");
  const filter: Record<string, unknown> = { eventId: ev._id };
  const status = params.get("status");
  if (status) filter.status = status;
  const q = params.get("q")?.trim();
  if (q) {
    const regs = await Registration.find({ registrationReference: q.toUpperCase() }).select("_id").lean();
    filter.$or = [{ paymentReference: q.toUpperCase() }, { providerTransactionId: { $regex: `^${escapeRegex(q.toUpperCase())}` } }, { registrationId: { $in: regs.map((r) => r._id) } }];
  }
  const [rows, total] = await Promise.all([Payment.find(filter).sort(page.sort).skip(page.skip).limit(page.pageSize).lean(), Payment.countDocuments(filter)]);
  const [people, regs, purpose] = await Promise.all([
    Participant.find({ _id: { $in: rows.map((r) => r.participantId) } }).select("fullName").lean(),
    Registration.find({ _id: { $in: rows.map((r) => r.registrationId) } }).select("registrationReference").lean(),
    withPurpose(rows),
  ]);
  return {
    rows: rows.map((p) => ({
      ...paymentDto(p),
      ...purpose(p),
      participantName: people.find((x) => x._id.equals(p.participantId))?.fullName ?? "",
      registrationReference: regs.find((x) => x._id.equals(p.registrationId))?.registrationReference ?? "",
    })),
    meta: page.meta(total),
  };
}

export async function getPaymentAdmin(actorOrNull: Actor | null, id: string) {
  requirePermission(actorOrNull, "payment.read");
  const p = await loadPayment(id);
  if (!p) throw notFound("Payment");
  return paymentDto(p);
}

export const PAYMENT_ACTIONS = ["verify", "reject", "waive", "refund"] as const;
export type PaymentAction = (typeof PAYMENT_ACTIONS)[number];
const RULES: Record<PaymentAction, { from: Status[]; to: Status; perm: "payment.verify" | "payment.refund" }> = {
  verify: { from: ["pending"], to: "verified", perm: "payment.verify" },
  reject: { from: ["pending"], to: "rejected", perm: "payment.verify" },
  waive: { from: ["pending", "rejected"], to: "waived", perm: "payment.verify" },
  refund: { from: ["verified"], to: "refunded", perm: "payment.refund" },
};

/**
 * Staff decisions on a payment. The registration mirrors the result in the same transaction, and a
 * verified or waived payment confirms the registration when every other condition already holds.
 */
export async function decidePayment(actorOrNull: Actor | null, id: string, action: PaymentAction, reason: string | null, requestId: string) {
  const rule = RULES[action];
  const actor = requirePermission(actorOrNull, rule.perm);
  return withTransaction(async (session) => {
    const p = await loadPayment(id, session);
    if (!p) throw notFound("Payment");
    const owner = await Participant.findById(p.participantId).select("userId").session(session).lean();
    if (owner && String(owner.userId) === actor.userId) throw forbidden("You can't decide on your own payment.");
    if (!rule.from.includes(p.status)) throw conflict(`A ${p.status} payment can't be ${rule.to}.`);
    const reg = await Registration.findById(p.registrationId).select("registrationStatus").session(session).lean();
    // A segment add-on is decided while the registration is pending or confirmed; it never touches the ticket.
    const sr = p.segmentId ? await SegmentRegistration.findOne({ registrationId: p.registrationId, segmentId: p.segmentId }).session(session).lean() : null;
    const live = p.segmentId ? ["pending", "confirmed"] : ["pending"];
    if (action !== "refund" && !live.includes(reg?.registrationStatus ?? "")) throw conflict(`The registration is ${reg?.registrationStatus ?? "missing"}.`);
    if (action === "refund" && !p.segmentId && reg?.registrationStatus === "confirmed") throw conflict("Cancel the registration first, so its ticket is revoked.");
    if (action === "refund" && sr && ["pending", "approved"].includes(sr.status)) throw conflict("Withdraw the participant from the segment first.");

    const now = new Date();
    const r = await Payment.updateOne(
      { _id: p._id, status: p.status },
      {
        $set: {
          status: rule.to,
          ...(action === "verify" ? { verifiedBy: actor.userId, verifiedAt: now } : {}),
          ...(action === "reject" ? { rejectionReason: reason } : {}),
          ...(action === "refund" ? { refundedAmountMinorUnits: p.amountMinorUnits } : {}),
        },
        $push: { statusHistory: { at: now, by: actor.userId, from: p.status, to: rule.to, reason } },
      },
      { session },
    );
    if (!r.modifiedCount) throw conflict("The payment changed. Reload and try again.");
    if (!p.segmentId) await Registration.updateOne({ _id: p.registrationId }, { $set: { paymentStatus: rule.to } }, { session });
    // A paid add-on releases its segment: approved now if the registration is confirmed, else with the confirmation.
    if (sr && (rule.to === "verified" || rule.to === "waived") && sr.status === "pending" && reg?.registrationStatus === "confirmed") {
      const seg = await Segment.findById(p.segmentId).select("approvalRequired").session(session).lean();
      if (seg && !seg.approvalRequired) await SegmentRegistration.updateOne({ _id: sr._id, status: "pending" }, { $set: { status: "approved", approvedAt: now, approvedBy: actor.userId } }, { session });
    }
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: `payment.${action}`, resourceType: "Payment", resourceId: id, previousState: { status: p.status }, newState: { status: rule.to, amountMinorUnits: p.amountMinorUnits }, reason, requestId }, session);
    if (owner && (action === "verify" || action === "reject")) {
      await notify([owner.userId], `payment:${p._id}:${p.statusHistory.length}`, action === "verify"
        ? { type: "payment", title: "Payment verified", message: `Payment ${p.paymentReference} was verified.`, actionUrl: "/portal", resourceType: "Payment", resourceId: id }
        : { type: "payment", priority: "important", title: "Payment not accepted", message: `Payment ${p.paymentReference} was rejected: ${reason}`, actionUrl: "/portal", resourceType: "Payment", resourceId: id }, session);
    }
    if (!p.segmentId && (rule.to === "verified" || rule.to === "waived")) await tryAutoConfirm(p.registrationId, session);
    return paymentDto((await loadPayment(id, session))!);
  });
}
