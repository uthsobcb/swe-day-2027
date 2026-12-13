import "server-only";
import { Types, type ClientSession } from "mongoose";
import { CheckIn, Checkpoint, Entitlement, Participant, Registration, Segment, SegmentRegistration, Ticket, User } from "@/server/models";
import { currentEvent } from "@/server/modules/event/event.service";
import { QR_PREFIX } from "@/server/modules/ticket/ticket.service";
import { withTransaction } from "@/server/database/transaction";
import type { Actor } from "@/server/security/authentication";
import { permissionsOf, requireCheckpointAccess, scopeOf } from "@/server/security/authorization";

/** Holds checkpoint.verify for at least one checkpoint. */
const isCheckpointStaff = (a: Actor) => permissionsOf(a).includes("checkpoint.verify");
import { hashToken } from "@/server/security/token";
import { AppError, forbidden, notFound } from "@/server/utils/errors";
import { escapeRegex } from "@/server/utils/pagination";

export const RESULT_CODES = [
  "VALID", "ALREADY_CHECKED_IN", "ALREADY_COLLECTED", "INVALID_TICKET", "REVOKED_TICKET", "EXPIRED_TICKET",
  "REGISTRATION_PENDING", "NOT_ELIGIBLE", "CHECKPOINT_CLOSED", "CHECKPOINT_ACCESS_DENIED",
] as const;
export type ResultCode = (typeof RESULT_CODES)[number];

type CheckpointDoc = NonNullable<Awaited<ReturnType<typeof loadCheckpoint>>>;
type TicketDoc = NonNullable<Awaited<ReturnType<typeof Ticket.findOne>>>;

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const TICKET_REF_RE = /^SWE-T-\d{6}$/i;
const PARTICIPANT_REF_RE = /^SWE-P-\d{6}$/i;

/** Checkpoint by id or slug in the current event. */
async function loadCheckpoint(idOrSlug: string, session?: ClientSession) {
  const ev = await currentEvent(session);
  const filter = Types.ObjectId.isValid(idOrSlug) ? { _id: idOrSlug, eventId: ev._id } : { slug: idOrSlug.toLowerCase(), eventId: ev._id };
  return Checkpoint.findOne(filter).session(session ?? null).lean();
}

/** Staff may use a checkpoint only within their grant scope; resource checkpoints also need consume rights. */
function assertAccess(actor: Actor | null, cp: CheckpointDoc, consuming: boolean) {
  requireCheckpointAccess(actor, String(cp._id), "checkpoint.verify");
  if (consuming && cp.type === "resource") requireCheckpointAccess(actor, String(cp._id), "checkpoint.consume");
}

/**
 * QR input (prefix + token, or a bare token) is matched by hash. A typed ticket or participant
 * reference is accepted only from authenticated checkpoint staff and is recorded as "manual".
 */
async function resolveTicket(input: string, session?: ClientSession): Promise<{ ticket: TicketDoc | null; method: "qr" | "manual"; rotated: boolean }> {
  const raw = input.trim();
  const token = raw.startsWith(QR_PREFIX) ? raw.slice(QR_PREFIX.length) : raw;
  if (TOKEN_RE.test(token)) {
    const h = hashToken(token);
    const t = await Ticket.findOne({ credentialHash: h }).session(session ?? null);
    if (t) return { ticket: t, method: "qr", rotated: false };
    const old = await Ticket.findOne({ previousCredentialHashes: h }).session(session ?? null);
    return { ticket: old, method: "qr", rotated: !!old };
  }
  if (TICKET_REF_RE.test(raw)) return { ticket: await Ticket.findOne({ ticketReference: raw.toUpperCase() }).session(session ?? null), method: "manual", rotated: false };
  if (PARTICIPANT_REF_RE.test(raw)) {
    const p = await Participant.findOne({ participantReference: raw.toUpperCase() }).session(session ?? null).select("_id").lean();
    const t = p ? await Ticket.findOne({ participantId: p._id }).sort({ createdAt: -1 }).session(session ?? null) : null;
    return { ticket: t, method: "manual", rotated: false };
  }
  return { ticket: null, method: "manual", rotated: false };
}

const checkpointOpen = (cp: CheckpointDoc, now = new Date()) => cp.status === "active" && (!cp.opensAt || now >= cp.opensAt) && (!cp.closesAt || now <= cp.closesAt);

/** Minimal person card for the volunteer: enough to match a face, nothing more. */
async function summary(ticket: TicketDoc, session?: ClientSession) {
  const p = await Participant.findById(ticket.participantId).session(session ?? null).select("fullName participantCategory department participantReference").lean();
  const segs = await SegmentRegistration.find({ registrationId: ticket.registrationId, status: "approved" }).session(session ?? null).select("segmentId").lean();
  const slugs = (await Segment.find({ _id: { $in: segs.map((s) => s.segmentId) } }).session(session ?? null).select("slug").lean()).map((s) => s.slug);
  return {
    participant: p ? { id: String(p._id), fullName: p.fullName, category: p.participantCategory, department: p.department, participantReference: p.participantReference, segments: slugs } : null,
    ticket: { id: String(ticket._id), ticketReference: ticket.ticketReference, status: ticket.status, credentialVersion: ticket.credentialVersion },
  };
}

async function previousUse(registrationId: Types.ObjectId, checkpointId: Types.ObjectId, session?: ClientSession) {
  const c = await CheckIn.findOne({ registrationId, checkpointId }).sort({ verifiedAt: -1 }).session(session ?? null).lean();
  if (!c) return null;
  const by = await User.findById(c.verifiedBy).session(session ?? null).select("name").lean();
  return { at: c.verifiedAt, by: by?.name ?? "staff", useNumber: c.useNumber };
}

/** Every rule, evaluated against current database state. Used by both verify and confirm. */
async function evaluate(cp: CheckpointDoc, ticket: TicketDoc | null, rotated: boolean, session?: ClientSession): Promise<{ code: ResultCode; message: string; allocation?: number }> {
  if (!checkpointOpen(cp)) return { code: "CHECKPOINT_CLOSED", message: "This checkpoint is closed." };
  if (!ticket) return { code: "INVALID_TICKET", message: "No ticket matches this code." };
  if (rotated) return { code: "REVOKED_TICKET", message: "This QR code was replaced by a reissued ticket." };
  if (ticket.status === "revoked") return { code: "REVOKED_TICKET", message: "This ticket has been revoked." };
  if (ticket.status === "suspended") return { code: "REVOKED_TICKET", message: "This ticket is suspended. Send the participant to the help desk." };
  if (ticket.status === "expired" || (ticket.expiresAt && ticket.expiresAt < new Date())) return { code: "EXPIRED_TICKET", message: "This ticket has expired." };

  const reg = await Registration.findById(ticket.registrationId).session(session ?? null).select("registrationStatus participantCategory").lean();
  if (!reg || reg.registrationStatus === "cancelled" || reg.registrationStatus === "rejected") return { code: "REVOKED_TICKET", message: "The registration behind this ticket is no longer active." };
  if (reg.registrationStatus !== "confirmed") return { code: "REGISTRATION_PENDING", message: "The registration is not confirmed yet." };

  const cats = cp.eligibilityRules?.categories ?? [];
  if (cats.length && !cats.includes(reg.participantCategory)) return { code: "NOT_ELIGIBLE", message: "This participant's category is not admitted here." };
  if (cp.type === "segment") {
    const q: Record<string, unknown> = { registrationId: ticket.registrationId, status: "approved" };
    if (cp.segmentId) q.segmentId = cp.segmentId;
    if (!(await SegmentRegistration.exists(q).session(session ?? null))) return { code: "NOT_ELIGIBLE", message: "Not an approved participant of this competition." };
  }

  if (cp.type === "resource") {
    const allocation = cp.maximumUses ?? 1;
    const ent = await Entitlement.findOne({ registrationId: ticket.registrationId, resourceType: cp.resourceType }).session(session ?? null).lean();
    if (ent?.status === "void") return { code: "NOT_ELIGIBLE", message: "This entitlement has been withdrawn." };
    if (ent && ent.consumedQuantity >= ent.allocatedQuantity) return { code: "ALREADY_COLLECTED", message: "Already collected." };
    return { code: "VALID", message: "Entitled. Hand over the item, then confirm.", allocation };
  }
  const uses = await CheckIn.countDocuments({ registrationId: ticket.registrationId, checkpointId: cp._id }).session(session ?? null);
  const max = cp.allowMultipleUses ? cp.maximumUses : 1;
  if (max != null && uses >= max) return { code: "ALREADY_CHECKED_IN", message: "Already checked in at this checkpoint." };
  return { code: "VALID", message: "Valid ticket. Admit after a visual check." };
}

export type VerifyInput = { credential: string; checkpoint: string };

/** Read-only preview. Never records anything. */
export async function verify(actor: Actor | null, input: VerifyInput) {
  const cp = await loadCheckpoint(input.checkpoint);
  if (!cp) throw notFound("Checkpoint");
  assertAccess(actor, cp, false);
  const { ticket, rotated } = await resolveTicket(input.credential);
  const r = await evaluate(cp, ticket, rotated);
  const out = { result: r.code, message: r.message, checkpoint: { id: String(cp._id), slug: cp.slug, name: cp.name }, recorded: false };
  if (!ticket) return { ...out, participant: null, ticket: null, previous: null };
  return { ...out, ...(await summary(ticket)), previous: r.code.startsWith("ALREADY") ? await previousUse(ticket.registrationId, cp._id) : null };
}

export type ConfirmInput = VerifyInput & { idempotencyKey: string; deviceReference?: string };

/**
 * Revalidates everything inside a transaction, then records the use. Single-use: the unique
 * (registration, checkpoint, useNumber) index admits exactly one of any concurrent attempts.
 * Resources: a conditional $inc never lets consumedQuantity pass allocatedQuantity.
 * Replaying the same idempotencyKey returns the original record instead of a second use.
 */
export async function confirm(actor: Actor | null, input: ConfirmInput) {
  const cp = await loadCheckpoint(input.checkpoint);
  if (!cp) throw notFound("Checkpoint");
  assertAccess(actor, cp, true);
  const userId = actor!.userId;

  const replay = async () => {
    const prev = await CheckIn.findOne({ idempotencyKey: { $eq: input.idempotencyKey, $type: "string" } }).lean();
    if (!prev) return null;
    if (String(prev.verifiedBy) !== userId || String(prev.checkpointId) !== String(cp._id)) throw new AppError("CONFLICT", "This request key was already used for a different check-in.");
    const t = await Ticket.findById(prev.ticketId);
    return { result: "VALID" as const, recorded: true, replayed: true, checkIn: { id: String(prev._id), at: prev.verifiedAt, useNumber: prev.useNumber }, ...(t ? await summary(t) : {}) };
  };
  const earlier = await replay();
  if (earlier) return earlier;

  try {
    return await withTransaction(async (s) => {
      const { ticket, method, rotated } = await resolveTicket(input.credential, s);
      const r = await evaluate(cp, ticket, rotated, s);
      if (r.code !== "VALID") throw new AppError("CONFLICT", r.message, [{ path: "result", message: r.code }]);
      const t = ticket!;
      const ev = await currentEvent(s);
      let useNumber: number;
      let entitlementId: Types.ObjectId | null = null;
      if (cp.type === "resource") {
        await Entitlement.updateOne(
          { registrationId: t.registrationId, resourceType: cp.resourceType },
          { $setOnInsert: { eventId: ev._id, registrationId: t.registrationId, resourceType: cp.resourceType, allocatedQuantity: r.allocation ?? 1, consumedQuantity: 0, status: "active" } },
          { upsert: true, session: s },
        );
        const ent = await Entitlement.findOneAndUpdate(
          { registrationId: t.registrationId, resourceType: cp.resourceType, status: "active", $expr: { $lt: ["$consumedQuantity", "$allocatedQuantity"] } },
          { $inc: { consumedQuantity: 1 } },
          { session: s, returnDocument: "after" },
        ).lean();
        if (!ent) throw new AppError("CONFLICT", "Already collected.", [{ path: "result", message: "ALREADY_COLLECTED" }]);
        entitlementId = ent._id;
        useNumber = ent.consumedQuantity;
      } else {
        useNumber = (await CheckIn.countDocuments({ registrationId: t.registrationId, checkpointId: cp._id }).session(s)) + 1;
      }
      const [ci] = await CheckIn.create(
        [{ eventId: ev._id, ticketId: t._id, registrationId: t.registrationId, participantId: t.participantId, checkpointId: cp._id, useNumber, entitlementId, quantity: 1, credentialVersion: t.credentialVersion, verifiedBy: userId, verificationMethod: method, idempotencyKey: input.idempotencyKey, deviceReference: input.deviceReference ?? null }],
        { session: s },
      );
      return { result: "VALID" as const, recorded: true, replayed: false, checkIn: { id: String(ci._id), at: ci.verifiedAt, useNumber }, ...(await summary(t, s)) };
    });
  } catch (e) {
    // A concurrent scan won the unique index: report it as the duplicate it is, never as success.
    if ((e as { code?: number }).code === 11000) {
      const again = await replay();
      if (again) return again;
      const code = cp.type === "resource" ? "ALREADY_COLLECTED" : "ALREADY_CHECKED_IN";
      throw new AppError("CONFLICT", code === "ALREADY_COLLECTED" ? "Already collected." : "Already checked in at this checkpoint.", [{ path: "result", message: code }]);
    }
    throw e;
  }
}

/* ───────── staff read models ───────── */

const checkpointView = (c: CheckpointDoc) => ({ id: String(c._id), slug: c.slug, name: c.name, type: c.type, location: c.location, resourceType: c.resourceType, open: checkpointOpen(c), opensAt: c.opensAt, closesAt: c.closesAt });

export async function assignedCheckpoints(actor: Actor) {
  if (!isCheckpointStaff(actor)) throw forbidden();
  const ev = await currentEvent();
  const scope = scopeOf(actor, "checkpoint.verify", "checkpointIds");
  const filter: Record<string, unknown> = { eventId: ev._id, status: "active" };
  if (scope !== "all") filter._id = { $in: scope.filter((id) => Types.ObjectId.isValid(id)) };
  return (await Checkpoint.find(filter).sort({ createdAt: 1 }).lean()).map(checkpointView);
}

function visibleCheckpointFilter(actor: Actor) {
  const scope = scopeOf(actor, "checkpoint.verify", "checkpointIds");
  return scope === "all" ? {} : { checkpointId: { $in: scope.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id)) } };
}

export async function recentCheckIns(actor: Actor, checkpoint?: string | null, limit = 50) {
  if (!isCheckpointStaff(actor)) throw forbidden();
  const filter: Record<string, unknown> = visibleCheckpointFilter(actor);
  if (checkpoint) {
    const cp = await loadCheckpoint(checkpoint);
    if (!cp) throw notFound("Checkpoint");
    requireCheckpointAccess(actor, String(cp._id));
    filter.checkpointId = cp._id;
  }
  const rows = await CheckIn.find(filter).sort({ verifiedAt: -1 }).limit(Math.min(limit, 200)).lean();
  const [people, tickets, cps, staff] = await Promise.all([
    Participant.find({ _id: { $in: rows.map((r) => r.participantId) } }).select("fullName").lean(),
    Ticket.find({ _id: { $in: rows.map((r) => r.ticketId) } }).select("ticketReference").lean(),
    Checkpoint.find({ _id: { $in: rows.map((r) => r.checkpointId) } }).select("slug name location").lean(),
    User.find({ _id: { $in: rows.map((r) => r.verifiedBy) } }).select("name").lean(),
  ]);
  const by = <T extends { _id: Types.ObjectId }>(xs: T[]) => new Map(xs.map((x) => [String(x._id), x]));
  const [P, T, C, U] = [by(people), by(tickets), by(cps), by(staff)];
  return rows.map((r) => ({
    id: String(r._id), ticketId: String(r.ticketId), participantId: String(r.participantId), name: P.get(String(r.participantId))?.fullName ?? "",
    ticketReference: T.get(String(r.ticketId))?.ticketReference ?? "", checkpoint: C.get(String(r.checkpointId))?.slug ?? "", location: C.get(String(r.checkpointId))?.location ?? "",
    at: r.verifiedAt, by: U.get(String(r.verifiedBy))?.name ?? "staff", method: r.verificationMethod, useNumber: r.useNumber,
  }));
}

export async function checkpointStats(actor: Actor, idOrSlug: string) {
  const cp = await loadCheckpoint(idOrSlug);
  if (!cp) throw notFound("Checkpoint");
  requireCheckpointAccess(actor, String(cp._id));
  const since = new Date(Date.now() - 15 * 60_000);
  const [total, unique, last15m] = await Promise.all([
    CheckIn.countDocuments({ checkpointId: cp._id }),
    CheckIn.distinct("registrationId", { checkpointId: cp._id }).then((x) => x.length),
    CheckIn.countDocuments({ checkpointId: cp._id, verifiedAt: { $gte: since } }),
  ]);
  return { checkpoint: checkpointView(cp), total, unique, last15m };
}

/** Name / reference lookup for the help desk. Checkpoint staff only; returns the minimal card. */
export async function searchForCheckIn(actor: Actor, q: string) {
  if (!isCheckpointStaff(actor)) throw forbidden();
  const term = q.trim().slice(0, 100);
  if (term.length < 2) return [];
  const rx = new RegExp(escapeRegex(term), "i");
  const viaTicket = await Ticket.find({ ticketReference: rx }).select("participantId").limit(10).lean();
  const people = await Participant.find({ $or: [{ fullName: rx }, { participantReference: rx }, { studentId: rx }, { _id: { $in: viaTicket.map((t) => t.participantId) } }] })
    .select("fullName participantCategory department participantReference").limit(10).lean();
  const tickets = await Ticket.find({ participantId: { $in: people.map((p) => p._id) } }).select("participantId ticketReference status").lean();
  return people.map((p) => {
    const t = tickets.find((x) => String(x.participantId) === String(p._id));
    return { id: String(p._id), fullName: p.fullName, category: p.participantCategory, department: p.department, participantReference: p.participantReference, ticketReference: t?.ticketReference ?? null, ticketStatus: t?.status ?? null };
  });
}
