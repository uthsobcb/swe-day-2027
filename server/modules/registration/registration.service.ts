import "server-only";
import { issueTicket, revokeTicketForRegistration } from "@/server/modules/ticket/ticket.service";
import { dropFromTeams } from "@/server/modules/team/team.service";
import { Types, type ClientSession } from "mongoose";
import { env } from "@/server/config/env";
import { withTransaction } from "@/server/database/transaction";
import { EventSettings } from "@/server/models/event-settings.model";
import { Participant } from "@/server/models/participant.model";
import { PAYMENT_STATUSES, Payment } from "@/server/models/payment.model";
import { Registration } from "@/server/models/registration.model";
import { Segment } from "@/server/models/segment.model";
import { SegmentRegistration } from "@/server/models/segment-registration.model";
import { User } from "@/server/models/user.model";
import { enqueue } from "@/server/integrations/queue/outbox";
import { audit } from "@/server/modules/audit/audit.service";
import { currentEvent, eventRegistrationOpen, registrationFee, windowOpen, type EventDoc } from "@/server/modules/event/event.service";
import { AppError, conflict, forbidden, invalid, notFound } from "@/server/utils/errors";
import { nextReference } from "@/server/utils/identifiers";
import { notify } from "@/server/modules/notification/notification.service";

/** Who is acting: a user, or the system (cron, automatic confirmation). */
export type ActorRef = { userId: string | null; role: string; requestId?: string };
export const SYSTEM: ActorRef = { userId: null, role: "system" };

type SegmentDoc = NonNullable<Awaited<ReturnType<typeof loadSegment>>>;
const loadSegment = (q: object, s?: ClientSession) => Segment.findOne(q).session(s ?? null).lean();

/* ───────── rules (pure) ───────── */

export function segmentRegistrationOpen(seg: Pick<SegmentDoc, "publicationStatus" | "lifecycleStatus" | "registrationOpensAt" | "registrationClosesAt">, now = new Date()) {
  return seg.publicationStatus === "published" && windowOpen(seg.lifecycleStatus === "registrationOpen", seg.registrationOpensAt, seg.registrationClosesAt, now);
}

export function segmentEligible(seg: Pick<SegmentDoc, "eligibilityRules">, category: string) {
  const allowed = seg.eligibilityRules?.categories ?? [];
  return allowed.length === 0 || allowed.includes(category);
}

/**
 * Registration state machine. Anything not listed is refused; generic PATCH can never change status.
 * correction requests keep the status `pending` and set verificationStatus instead.
 */
export const TRANSITIONS = {
  submit: ["draft"],
  resubmit: ["pending"],
  confirm: ["pending"],
  reject: ["pending"],
  requestCorrection: ["pending"],
  cancel: ["draft", "pending", "confirmed"],
} as const satisfies Record<string, readonly string[]>;

/* ───────── capacity (atomic, conditional increments) ───────── */

async function reserveEventSeat(ev: EventDoc, session: ClientSession) {
  const limit = ev.maximumParticipants;
  const r = await EventSettings.updateOne(
    { _id: ev._id, ...(limit == null ? {} : { reservedCount: { $lt: limit } }) },
    { $inc: { reservedCount: 1 } },
    { session },
  );
  if (!r.modifiedCount) throw conflict("Registration has reached its capacity.");
}

const releaseEventSeat = (eventId: Types.ObjectId, session: ClientSession) =>
  EventSettings.updateOne({ _id: eventId, reservedCount: { $gt: 0 } }, { $inc: { reservedCount: -1 } }, { session });

async function reserveSegmentSeat(seg: SegmentDoc, session: ClientSession) {
  const limit = seg.participantCapacity;
  const r = await Segment.updateOne({ _id: seg._id, ...(limit == null ? {} : { reservedCount: { $lt: limit } }) }, { $inc: { reservedCount: 1 } }, { session });
  if (!r.modifiedCount) throw conflict(`${seg.name} is full.`, [{ path: "segments", message: `${seg.slug} is full` }]);
}

const releaseSegmentSeat = (segmentId: Types.ObjectId, session: ClientSession) =>
  Segment.updateOne({ _id: segmentId, reservedCount: { $gt: 0 } }, { $inc: { reservedCount: -1 } }, { session });

/* ───────── helpers ───────── */

async function assertSegmentsSelectable(ev: EventDoc, slugs: string[], category: string, session: ClientSession) {
  const unique = [...new Set(slugs)];
  const segs = await Segment.find({ eventId: ev._id, slug: { $in: unique }, publicationStatus: "published" }).session(session).lean();
  const details: { path: string; message: string }[] = [];
  for (const slug of unique) {
    const s = segs.find((x) => x.slug === slug);
    if (!s) details.push({ path: "segments", message: `${slug}: not available` });
    else if (!segmentRegistrationOpen(s)) details.push({ path: "segments", message: `${slug}: registration is not open` });
    else if (!segmentEligible(s, category)) details.push({ path: "segments", message: `${slug}: not open to ${category} participants` });
  }
  if (details.length) throw invalid("Some selected segments cannot be registered for.", details);
  return segs;
}

/** Included with every registration: each open segment that is explicitly free, has room and hasn't already turned this person down. */
async function freeSegments(ev: EventDoc, participantId: Types.ObjectId, category: string, session: ClientSession) {
  const taken = await SegmentRegistration.distinct("segmentId", { participantId, status: { $ne: "withdrawn" } }).session(session);
  const segs = await Segment.find({ _id: { $nin: taken }, eventId: ev._id, publicationStatus: "published", feeMinorUnits: 0 }).session(session).lean();
  return segs.filter((s) => segmentRegistrationOpen(s) && segmentEligible(s, category) && (s.participantCapacity == null || s.reservedCount < s.participantCapacity));
}

async function transition(
  id: Types.ObjectId | string,
  action: keyof typeof TRANSITIONS,
  to: string,
  actor: ActorRef,
  session: ClientSession,
  set: Record<string, unknown> = {},
  reason?: string | null,
  extraFilter: Record<string, unknown> = {},
) {
  const before = await Registration.findById(id).session(session).lean();
  if (!before) throw notFound("Registration");
  const doc = await Registration.findOneAndUpdate(
    { _id: id, registrationStatus: { $in: TRANSITIONS[action] }, ...extraFilter },
    { $set: { registrationStatus: to, ...set }, $push: { statusHistory: { at: new Date(), by: actor.userId ?? "system", from: before.registrationStatus, to, reason: reason ?? undefined } } },
    { session, returnDocument: "after" },
  ).lean();
  if (!doc) throw conflict(`This registration is ${before.registrationStatus}; it cannot be ${action === "requestCorrection" ? "sent back for correction" : `${action}ed`} now.`);
  await audit(
    {
      actorId: actor.userId, actorRole: actor.role, action: `registration.${action}`, resourceType: "Registration", resourceId: String(id),
      previousState: { registrationStatus: before.registrationStatus, verificationStatus: before.verificationStatus, paymentStatus: before.paymentStatus },
      newState: { registrationStatus: doc.registrationStatus, verificationStatus: doc.verificationStatus, paymentStatus: doc.paymentStatus },
      reason, requestId: actor.requestId,
    },
    session,
  );
  return doc;
}

/** Frees every seat a registration holds (event + its segment registrations). */
async function releaseAll(reg: { _id: Types.ObjectId; eventId: Types.ObjectId; holdsSeat: boolean }, segStatus: "rejected" | "withdrawn", session: ClientSession) {
  if (reg.holdsSeat) {
    await releaseEventSeat(reg.eventId, session);
    await Registration.updateOne({ _id: reg._id }, { $set: { holdsSeat: false, reservationExpiresAt: null } }, { session });
  }
  const held = await SegmentRegistration.find({ registrationId: reg._id, status: { $in: ["pending", "approved"] } }).session(session).lean();
  for (const sr of held) {
    await SegmentRegistration.updateOne({ _id: sr._id }, { $set: { status: segStatus } }, { session });
    await releaseSegmentSeat(sr.segmentId, session);
  }
  if (held.some((sr) => sr.teamId)) await dropFromTeams(held[0].participantId, session);
}

/* ───────── workflow ───────── */

/**
 * Creates the participant's general registration with chosen segments. With submit=true (the
 * public sign-up flow) it is submitted at once. Pass `session` to join a caller's transaction.
 */
export async function createRegistration(
  input: { participantId: string | Types.ObjectId; segmentSlugs: string[]; submit: boolean },
  actor: ActorRef,
  session: ClientSession,
) {
  const ev = await currentEvent(session);
  if (!eventRegistrationOpen(ev)) throw conflict("Registration is not open.");
  const participant = await Participant.findById(input.participantId).session(session).lean();
  if (!participant) throw notFound("Participant profile");
  if (!ev.participantCategories.includes(participant.participantCategory)) throw invalid("Your participant category cannot register for this event.");
  const segs = await assertSegmentsSelectable(ev, input.segmentSlugs, participant.participantCategory, session);
  if (await Registration.exists({ eventId: ev._id, participantId: participant._id, registrationStatus: { $in: ["draft", "pending", "confirmed"] } }).session(session)) {
    throw conflict("You already have an active registration for this event.");
  }
  const [reg] = await Registration.create(
    [{ eventId: ev._id, registrationReference: await nextReference("registration", session), participantId: participant._id, participantCategory: participant.participantCategory, registrationStatus: "draft", selectedSegmentIds: segs.map((s) => s._id), currency: (ev.feeConfiguration as { currency?: string })?.currency ?? "BDT" }],
    { session },
  );
  await audit({ actorId: actor.userId, actorRole: actor.role, action: "registration.create", resourceType: "Registration", resourceId: String(reg._id), requestId: actor.requestId }, session);
  return input.submit ? submitRegistration(reg._id, actor, session) : reg.toObject();
}

/** Draft → pending: reserves event + segment seats, snapshots the fee. Resubmits after a correction request. */
export async function submitRegistration(id: Types.ObjectId | string, actor: ActorRef, session: ClientSession) {
  const reg = await Registration.findById(id).session(session).lean();
  if (!reg) throw notFound("Registration");
  if (reg.registrationStatus === "pending" && reg.verificationStatus === "correctionRequested") {
    const doc = await transition(id, "resubmit", "pending", actor, session, { verificationStatus: "pending", correctionReason: null }, null, { verificationStatus: "correctionRequested" });
    return (await tryAutoConfirm(doc._id, session)) ?? doc;
  }
  const ev = await currentEvent(session);
  if (!eventRegistrationOpen(ev)) throw conflict("Registration is not open.");
  const slugs = (await Segment.find({ _id: { $in: reg.selectedSegmentIds } }).session(session).select("slug").lean()).map((s) => s.slug);
  const picked = await assertSegmentsSelectable(ev, slugs, reg.participantCategory, session);
  const free = await freeSegments(ev, reg.participantId, reg.participantCategory, session);
  const segs = [...picked, ...free.filter((f) => !slugs.includes(f.slug))];

  await reserveEventSeat(ev, session);
  for (const seg of segs) await joinSegment(reg, seg, session);

  const fee = registrationFee(ev, reg.participantCategory, segs);
  const payable = ev.paymentRequired && fee.amountMinorUnits > 0;
  const now = new Date();
  const doc = await transition(id, "submit", "pending", actor, session, {
    holdsSeat: true,
    selectedSegmentIds: segs.map((s) => s._id),
    registeredAt: now,
    feeSnapshot: fee,
    paymentStatus: payable ? "pending" : "notRequired",
    reservationExpiresAt: payable && ev.reservationHoldHours ? new Date(now.getTime() + ev.reservationHoldHours * 3_600_000) : null,
  });
  if (payable) {
    await Payment.create(
      [{ eventId: ev._id, registrationId: doc._id, participantId: doc.participantId, paymentReference: await nextReference("payment", session), amountMinorUnits: fee.amountMinorUnits, currency: doc.currency, statusHistory: [{ at: now, by: actor.userId ?? "system", to: "pending" }] }],
      { session },
    );
  }
  return (await tryAutoConfirm(doc._id, session)) ?? doc;
}

/** Creates (or revives a withdrawn) segment registration and takes a seat. */
async function joinSegment(reg: { _id: Types.ObjectId; eventId: Types.ObjectId; participantId: Types.ObjectId; registrationStatus: string }, seg: SegmentDoc, session: ClientSession, awaitingPayment = false) {
  const existing = await SegmentRegistration.findOne({ participantId: reg.participantId, segmentId: seg._id }).session(session).lean();
  if (existing && existing.status !== "withdrawn") {
    if (existing.status === "pending" || existing.status === "approved") throw conflict(`You are already registered for ${seg.name}.`);
    throw forbidden(`You cannot register for ${seg.name} again.`);
  }
  await reserveSegmentSeat(seg, session);
  const autoApprove = reg.registrationStatus === "confirmed" && !seg.approvalRequired && !awaitingPayment;
  const fields = { eventId: reg.eventId, registrationId: reg._id, participationType: seg.participationType, status: (autoApprove ? "approved" : "pending") as "approved" | "pending", registeredAt: new Date(), approvedAt: autoApprove ? new Date() : null, withdrawalReason: null };
  if (existing) {
    // Conditional on still being withdrawn, so two concurrent re-joins cannot both succeed.
    const r = await SegmentRegistration.updateOne({ _id: existing._id, status: "withdrawn" }, { $set: fields }, { session });
    if (!r.modifiedCount) throw conflict(`You are already registered for ${seg.name}.`);
  } else {
    await SegmentRegistration.create([{ participantId: reg.participantId, segmentId: seg._id, ...fields }], { session });
  }
}

/** Confirms automatically when the event needs no manual approval and every condition already holds. */
export async function tryAutoConfirm(id: Types.ObjectId | string, session: ClientSession) {
  const ev = await currentEvent(session);
  if (ev.manualApprovalRequired) return null;
  const block = await confirmationBlockers(id, ev, session);
  return block.length ? null : confirmRegistration(id, SYSTEM, session);
}

/** Every reason this registration cannot be confirmed yet (empty = confirmable). */
export async function confirmationBlockers(id: Types.ObjectId | string, ev: EventDoc, session?: ClientSession) {
  const reg = await Registration.findById(id).session(session ?? null).lean();
  if (!reg) throw notFound("Registration");
  const participant = await Participant.findById(reg.participantId).session(session ?? null).select("userId").lean();
  const user = participant && (await User.findById(participant.userId).session(session ?? null).select("emailVerifiedAt accountStatus").lean());
  const out: string[] = [];
  if (reg.registrationStatus !== "pending") out.push(`registration is ${reg.registrationStatus}`);
  if (reg.verificationStatus === "correctionRequested") out.push("a correction is outstanding");
  if (!["notRequired", "verified", "waived"].includes(reg.paymentStatus)) out.push(`payment is ${reg.paymentStatus}`);
  if (ev.emailVerificationRequired && !user?.emailVerifiedAt) out.push("email is not verified");
  if (user?.accountStatus === "suspended" || user?.accountStatus === "disabled") out.push("account is not active");
  return out;
}

export async function confirmRegistration(id: Types.ObjectId | string, actor: ActorRef, session: ClientSession) {
  const ev = await currentEvent(session);
  const blockers = await confirmationBlockers(id, ev, session);
  if (blockers.length) throw conflict(`Cannot confirm: ${blockers.join("; ")}.`);
  const now = new Date();
  const doc = await transition(id, "confirm", "confirmed", actor, session, {
    verificationStatus: "verified", confirmedAt: now, reservationExpiresAt: null,
    ...(actor.userId ? { reviewedBy: actor.userId, reviewedAt: now } : {}),
  });
  // Segments that need no coordinator approval are approved with the general registration, except add-ons still unpaid.
  const unpaid = await Payment.distinct("segmentId", { registrationId: doc._id, segmentId: { $ne: null }, status: { $in: ["pending", "rejected"] } }).session(session);
  const pendingSegs = (await SegmentRegistration.find({ registrationId: doc._id, status: "pending" }).session(session).select("segmentId").lean()).map((s) => s.segmentId);
  const open = await Segment.find({ _id: { $in: pendingSegs, $nin: unpaid }, approvalRequired: false }).session(session).select("_id").lean();
  if (open.length) {
    await SegmentRegistration.updateMany({ registrationId: doc._id, status: "pending", segmentId: { $in: open.map((s) => s._id) } }, { $set: { status: "approved", approvedAt: now, approvedBy: actor.userId } }, { session });
  }
  // Every issuance precondition (confirmed, payment settled, identity verified, not cancelled) was just checked.
  await issueTicket(doc, actor, session);
  const participant = await Participant.findById(doc.participantId).session(session).select("userId fullName").lean();
  const user = await User.findById(participant!.userId).session(session).select("email").lean();
  await notify([participant!.userId], `registration-confirmed:${doc._id}`, { type: "registration", priority: "important", title: "Your registration is confirmed", message: "Your e-ticket is ready in the portal.", actionUrl: "/portal/ticket", resourceType: "Registration", resourceId: String(doc._id) }, session);
  await enqueue("email.send", { to: user!.email, template: "registrationConfirmed", vars: { name: participant!.fullName, reference: doc.registrationReference, url: `${env().APP_URL}/portal` } }, `email:registration-confirmed:${doc._id}`, session);
  return doc;
}

export async function rejectRegistration(id: string, reason: string, actor: ActorRef, session: ClientSession) {
  const now = new Date();
  const doc = await transition(id, "reject", "rejected", actor, session, { rejectionReason: reason, reviewedBy: actor.userId, reviewedAt: now }, reason);
  await releaseAll(doc, "rejected", session);
  return doc;
}

export async function requestCorrection(id: string, reason: string, actor: ActorRef, session: ClientSession) {
  return transition(id, "requestCorrection", "pending", actor, session, { verificationStatus: "correctionRequested", correctionReason: reason, reviewedBy: actor.userId, reviewedAt: new Date() }, reason);
}

/** Cancelling keeps the record (history, fee snapshot) and frees its seats. */
export async function cancelRegistration(id: string, reason: string, actor: ActorRef, session: ClientSession) {
  const doc = await transition(id, "cancel", "cancelled", actor, session, { cancellationReason: reason }, reason);
  await releaseAll(doc, "withdrawn", session);
  await revokeTicketForRegistration(doc._id, `Registration cancelled: ${reason}`, actor, session);
  return doc;
}

/** Changes a draft's segment selection. Status never changes through this path. */
export async function updateDraft(id: string, segmentSlugs: string[], actor: ActorRef, session: ClientSession) {
  const reg = await Registration.findById(id).session(session).lean();
  if (!reg) throw notFound("Registration");
  if (reg.registrationStatus !== "draft") throw conflict("Only a draft registration can be edited; use segment registration for later changes.");
  const ev = await currentEvent(session);
  const segs = await assertSegmentsSelectable(ev, segmentSlugs, reg.participantCategory, session);
  const r = await Registration.findOneAndUpdate({ _id: id, registrationStatus: "draft" }, { $set: { selectedSegmentIds: segs.map((s) => s._id) } }, { session, returnDocument: "after" }).lean();
  if (!r) throw conflict("This registration changed while you were editing it.");
  await audit({ actorId: actor.userId, actorRole: actor.role, action: "registration.update_draft", resourceType: "Registration", resourceId: id, newState: { segments: segmentSlugs }, requestId: actor.requestId }, session);
  return r;
}

/* ───────── segment registration after sign-up ───────── */

async function activeRegistration(participantId: string, session: ClientSession) {
  const ev = await currentEvent(session);
  const reg = await Registration.findOne({ eventId: ev._id, participantId, registrationStatus: { $in: ["pending", "confirmed"] } }).session(session).lean();
  if (!reg) throw conflict("Register for the event before joining segments.");
  return { ev, reg };
}

export async function registerForSegment(participantId: string, slug: string, actor: ActorRef, session: ClientSession) {
  const { ev, reg } = await activeRegistration(participantId, session);
  const [seg] = await assertSegmentsSelectable(ev, [slug], reg.participantCategory, session);
  // Segments added after submission were not in the registration fee, so they are charged on their own.
  const fee = ev.paymentRequired && seg.feeChargedOn !== "approval" && Number.isInteger(seg.feeMinorUnits) && seg.feeMinorUnits! > 0 ? seg.feeMinorUnits! : 0;
  const prior = fee ? await Payment.findOne({ registrationId: reg._id, segmentId: seg._id }).session(session).lean() : null;
  const alreadyPaid = prior?.status === "verified" || prior?.status === "waived";
  const charge = fee > 0 && !alreadyPaid;
  await joinSegment(reg, seg, session, charge);
  let payment = null;
  if (charge) payment = await chargeSegment(reg, seg._id, fee, prior, actor, session);
  await audit({ actorId: actor.userId, actorRole: actor.role, action: "segment_registration.create", resourceType: "Segment", resourceId: String(seg._id), newState: { participantId, feeMinorUnits: charge ? fee : 0 }, requestId: actor.requestId }, session);
  const sr = await SegmentRegistration.findOne({ participantId, segmentId: seg._id }).session(session).lean();
  return { ...sr!, payment };
}

/** Opens (or re-opens) the add-on payment for a segment joined after submission. Never marks anything paid. */
async function chargeSegment(reg: { _id: Types.ObjectId; eventId: Types.ObjectId; participantId: Types.ObjectId; currency?: string }, segmentId: Types.ObjectId, fee: number, prior: { _id: Types.ObjectId; status: (typeof PAYMENT_STATUSES)[number] } | null, actor: ActorRef, session: ClientSession) {
  const now = new Date();
  const by = actor.userId ?? "system";
  if (prior?.status === "pending" || prior?.status === "rejected") return { id: String(prior._id), amountMinorUnits: fee };
  if (prior) {
    // Cancelled or refunded earlier: the participant re-joined, so the fee is due again.
    await Payment.updateOne(
      { _id: prior._id, status: prior.status },
      { $set: { status: "pending", amountMinorUnits: fee, providerTransactionId: null, method: "", rejectionReason: null, verifiedAt: null, verifiedBy: null, refundedAmountMinorUnits: 0 }, $push: { statusHistory: { at: now, by, from: prior.status, to: "pending", reason: "Segment joined again" } } },
      { session },
    );
    return { id: String(prior._id), amountMinorUnits: fee };
  }
  const [p] = await Payment.create(
    [{ eventId: reg.eventId, registrationId: reg._id, segmentId, participantId: reg.participantId, paymentReference: await nextReference("payment", session), amountMinorUnits: fee, currency: reg.currency ?? "BDT", statusHistory: [{ at: now, by, to: "pending", reason: "Segment added after registration" }] }],
    { session },
  );
  return { id: String(p._id), amountMinorUnits: fee };
}

export async function withdrawFromSegment(participantId: string, slug: string, reason: string | null, actor: ActorRef, session: ClientSession) {
  const ev = await currentEvent(session);
  const seg = await loadSegment({ eventId: ev._id, slug }, session);
  if (!seg) throw notFound("Segment");
  const sr = await SegmentRegistration.findOneAndUpdate(
    { participantId, segmentId: seg._id, status: { $in: ["pending", "approved"] } },
    { $set: { status: "withdrawn", withdrawalReason: reason } },
    { session, returnDocument: "after" },
  ).lean();
  if (!sr) throw notFound("Segment registration");
  if (sr.teamId) throw conflict("Leave your team before withdrawing from this segment.");
  await releaseSegmentSeat(seg._id, session);
  // An unpaid add-on for this segment is no longer owed. Paid ones stay; refunds are a finance decision.
  await Payment.updateOne(
    { participantId, segmentId: seg._id, status: { $in: ["pending", "rejected"] } },
    { $set: { status: "cancelled" }, $push: { statusHistory: { at: new Date(), by: actor.userId ?? "system", to: "cancelled", reason: "Segment withdrawn" } } },
    { session },
  );
  await audit({ actorId: actor.userId, actorRole: actor.role, action: "segment_registration.withdraw", resourceType: "Segment", resourceId: String(seg._id), newState: { participantId }, reason, requestId: actor.requestId }, session);
}

/* ───────── jobs ───────── */

/** Cancels unpaid pending registrations whose seat hold expired. Safe to re-run. */
export async function releaseExpiredReservations(limit = 100) {
  const expired = await Registration.find({ registrationStatus: "pending", paymentStatus: "pending", reservationExpiresAt: { $lt: new Date() } }).limit(limit).select("_id").lean();
  let released = 0;
  for (const r of expired) {
    try {
      await withTransaction((s) => cancelRegistration(String(r._id), "Payment was not completed before the reservation expired.", SYSTEM, s));
      released++;
    } catch (e) {
      if (!(e instanceof AppError && e.code === "CONFLICT")) throw e; // already moved on
    }
  }
  return { released };
}
