import "server-only";
import { Types, type ClientSession } from "mongoose";
import { env } from "@/server/config/env";
import { CheckIn, Checkpoint, Participant, Registration, Ticket } from "@/server/models";
import { audit } from "@/server/modules/audit/audit.service";
import type { ActorRef } from "@/server/modules/registration/registration.service";
import { withTransaction } from "@/server/database/transaction";
import { decrypt, encrypt, hashToken, randomToken } from "@/server/security/token";
import { conflict, notFound } from "@/server/utils/errors";
import { nextReference } from "@/server/utils/identifiers";
import { escapeRegex, pagination } from "@/server/utils/pagination";
import { userNames } from "@/server/modules/registration/admin-registration.service";

/** QR payload = prefix + opaque 256-bit token. Scanners treat it as data, never as a URL. */
export const QR_PREFIX = "SWE27:";

type TicketDoc = { _id: Types.ObjectId; credentialCiphertext: string; credentialVersion: number };
const aad = (id: Types.ObjectId | string, version: number) => `ticket:${id}:v${version}`;

function newCredential(id: Types.ObjectId, version: number) {
  const token = randomToken(32);
  return { token, credentialHash: hashToken(token), credentialCiphertext: encrypt(token, env().TICKET_ENCRYPTION_KEY, aad(id, version)) };
}

export const qrPayloadOf = (t: TicketDoc) => QR_PREFIX + decrypt(t.credentialCiphertext, env().TICKET_ENCRYPTION_KEY, aad(t._id, t.credentialVersion));

/**
 * Issues the registration's ticket inside the confirming transaction. The caller has already
 * checked every precondition (confirmed, payment settled, identity verified); the unique index on
 * registrationId guarantees at most one ticket. Idempotent: an existing ticket is returned.
 */
export async function issueTicket(reg: { _id: Types.ObjectId; eventId: Types.ObjectId; participantId: Types.ObjectId; registrationStatus: string }, actor: ActorRef, session: ClientSession) {
  if (reg.registrationStatus !== "confirmed") throw conflict("Tickets are issued only for confirmed registrations.");
  const existing = await Ticket.findOne({ registrationId: reg._id }).session(session).lean();
  if (existing) return existing;
  const _id = new Types.ObjectId();
  const { credentialHash, credentialCiphertext } = newCredential(_id, 1);
  const [t] = await Ticket.create(
    [{ _id, eventId: reg.eventId, registrationId: reg._id, participantId: reg.participantId, ticketReference: await nextReference("ticket", session), credentialHash, credentialCiphertext, statusHistory: [{ at: new Date(), by: actor.userId, to: "active" }] }],
    { session },
  );
  await audit({ actorId: actor.userId, actorRole: actor.role, action: "ticket.issue", resourceType: "Ticket", resourceId: String(_id), newState: { ticketReference: t.ticketReference }, requestId: actor.requestId }, session);
  return t.toObject();
}

const ACTIONS = {
  suspend: { from: ["active"], to: "suspended" },
  revoke: { from: ["active", "suspended"], to: "revoked" },
  reactivate: { from: ["suspended", "revoked"], to: "active" },
} as const;
export type TicketAction = keyof typeof ACTIONS | "reissue";

async function assertRegistrationConfirmed(registrationId: Types.ObjectId, session: ClientSession) {
  const reg = await Registration.findById(registrationId).session(session).select("registrationStatus").lean();
  if (reg?.registrationStatus !== "confirmed") throw conflict("The registration is not confirmed, so this ticket cannot be made valid.");
}

export async function changeTicketStatus(id: string, action: keyof typeof ACTIONS, reason: string, actor: ActorRef, session: ClientSession) {
  if (!Types.ObjectId.isValid(id)) throw notFound("Ticket");
  const cur = await Ticket.findById(id).session(session).lean();
  if (!cur) throw notFound("Ticket");
  const { from, to } = ACTIONS[action];
  if (action === "reactivate") await assertRegistrationConfirmed(cur.registrationId, session);
  const now = new Date();
  const doc = await Ticket.findOneAndUpdate(
    { _id: id, status: { $in: from } },
    {
      $set: { status: to, ...(to === "revoked" ? { revokedAt: now, revokedBy: actor.userId, revocationReason: reason } : to === "active" ? { revokedAt: null, revokedBy: null, revocationReason: null } : {}) },
      $push: { statusHistory: { at: now, by: actor.userId, from: cur.status, to, reason } },
    },
    { session, returnDocument: "after" },
  ).lean();
  if (!doc) throw conflict(`A ${cur.status} ticket cannot be ${action === "reactivate" ? "reactivated" : `${action}ed`}.`);
  await audit({ actorId: actor.userId, actorRole: actor.role, action: `ticket.${action}`, resourceType: "Ticket", resourceId: id, previousState: { status: cur.status }, newState: { status: to }, reason, requestId: actor.requestId }, session);
  return doc;
}

/**
 * New credential on the same ticket: the old QR stops working immediately (and reads as revoked),
 * check-ins and entitlements stay attached to the registration, so nothing can be collected twice.
 */
export async function reissueTicket(id: string, reason: string, actor: ActorRef, session: ClientSession) {
  if (!Types.ObjectId.isValid(id)) throw notFound("Ticket");
  const cur = await Ticket.findById(id).session(session).lean();
  if (!cur) throw notFound("Ticket");
  await assertRegistrationConfirmed(cur.registrationId, session);
  const version = cur.credentialVersion + 1;
  const { credentialHash, credentialCiphertext } = newCredential(cur._id, version);
  const now = new Date();
  const doc = await Ticket.findOneAndUpdate(
    { _id: id, credentialVersion: cur.credentialVersion },
    {
      $set: { credentialHash, credentialCiphertext, credentialVersion: version, status: "active", issuedAt: now, revokedAt: null, revokedBy: null, revocationReason: null },
      $push: { previousCredentialHashes: cur.credentialHash, statusHistory: { at: now, by: actor.userId, from: cur.status, to: "active", reason: `Reissued (v${version}): ${reason}` } },
    },
    { session, returnDocument: "after" },
  ).lean();
  if (!doc) throw conflict("This ticket changed while you were reissuing it. Reload and try again.");
  await audit({ actorId: actor.userId, actorRole: actor.role, action: "ticket.reissue", resourceType: "Ticket", resourceId: id, previousState: { credentialVersion: cur.credentialVersion, status: cur.status }, newState: { credentialVersion: version, status: "active" }, reason, requestId: actor.requestId }, session);
  return doc;
}

const adminView = (t: Record<string, unknown>) => {
  const rest = { ...t };
  const prev = rest.previousCredentialHashes;
  delete rest.credentialHash;
  delete rest.credentialCiphertext;
  delete rest.previousCredentialHashes;
  return { ...rest, revokedCredentialCount: Array.isArray(prev) ? prev.length : 0 };
};

/** Called when a confirmed registration is cancelled. */
export async function revokeTicketForRegistration(registrationId: Types.ObjectId, reason: string, actor: ActorRef, session: ClientSession) {
  const t = await Ticket.findOne({ registrationId, status: { $in: ["active", "suspended"] } }).session(session).select("_id").lean();
  if (t) await changeTicketStatus(String(t._id), "revoke", reason, actor, session);
}

/** Staff-facing: the response never carries the credential, its hash or its ciphertext. */
export const applyTicketAction = async (id: string, action: TicketAction, reason: string, actor: ActorRef) =>
  adminView(await withTransaction((s) => (action === "reissue" ? reissueTicket(id, reason, actor, s) : changeTicketStatus(id, action, reason, actor, s))));

/* ───────── read models ───────── */

/** Replaces user ids in the status history with display names for staff views. */
async function withNames<T extends { statusHistory: { by?: unknown }[] }>(t: T): Promise<T> {
  const names = await userNames(t.statusHistory.map((h) => h.by));
  return { ...t, statusHistory: t.statusHistory.map((h) => ({ ...h, by: h.by ? names.get(String(h.by)) ?? "staff" : "System" })) };
}

async function checkInSummaries(registrationId: Types.ObjectId) {
  const rows = await CheckIn.find({ registrationId }).sort({ verifiedAt: 1 }).select("checkpointId verifiedAt useNumber").lean();
  const cps = new Map((await Checkpoint.find({ _id: { $in: rows.map((r) => r.checkpointId) } }).select("slug name location").lean()).map((c) => [String(c._id), c]));
  return rows.map((r) => {
    const cp = cps.get(String(r.checkpointId));
    return { id: String(r._id), checkpoint: cp?.slug ?? "", checkpointName: cp?.name ?? "", location: cp?.location ?? "", at: r.verifiedAt };
  });
}

/** The participant's own ticket. The QR payload is returned only while the ticket admits. */
export async function getMyTicket(participantId: string) {
  const t = await Ticket.findOne({ participantId }).sort({ createdAt: -1 }).lean();
  if (!t) return null;
  return {
    id: String(t._id), ticketReference: t.ticketReference, status: t.status, credentialVersion: t.credentialVersion, issuedAt: t.issuedAt, expiresAt: t.expiresAt,
    qrPayload: t.status === "active" ? qrPayloadOf(t) : null, statusHistory: t.statusHistory, checkIns: await checkInSummaries(t.registrationId),
  };
}

export async function ticketStatusFor(id: string) {
  if (!Types.ObjectId.isValid(id)) throw notFound("Ticket");
  const t = await Ticket.findById(id).select("ticketReference status participantId credentialVersion").lean();
  if (!t) throw notFound("Ticket");
  return t;
}

/** ?status&q&page&pageSize&sort. Never returns credentials or their hashes. */
export async function listTickets(params: URLSearchParams) {
  const p = pagination(params, ["createdAt", "ticketReference", "issuedAt"], "-createdAt");
  const match: Record<string, unknown> = {};
  const status = params.get("status");
  if (status) match.status = status;
  const q = params.get("q")?.trim().slice(0, 100);
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    const people = await Participant.find({ $or: [{ fullName: rx }, { studentId: rx }, { participantReference: rx }] }).select("_id").limit(500).lean();
    match.$or = [{ ticketReference: rx }, { participantId: { $in: people.map((x) => x._id) } }];
  }
  const [raw, total] = await Promise.all([Ticket.find(match).sort(p.sort).skip(p.skip).limit(p.pageSize).lean(), Ticket.countDocuments(match)]);
  const rows = await Promise.all(raw.map(withNames));
  const [people, checks, cps] = await Promise.all([
    Participant.find({ _id: { $in: rows.map((r) => r.participantId) } }).select("fullName participantCategory participantReference studentId department").lean(),
    CheckIn.find({ registrationId: { $in: rows.map((r) => r.registrationId) } }).select("registrationId checkpointId verifiedAt verifiedBy").lean(),
    Checkpoint.find().select("slug name location").lean(),
  ]);
  const pById = new Map(people.map((x) => [String(x._id), x]));
  const cpById = new Map(cps.map((c) => [String(c._id), c]));
  return {
    rows: rows.map((t) => ({
      ...adminView(t),
      participant: pById.get(String(t.participantId)) ?? null,
      checkIns: checks.filter((c) => String(c.registrationId) === String(t.registrationId)).map((c) => ({ id: String(c._id), checkpoint: cpById.get(String(c.checkpointId))?.slug ?? "", location: cpById.get(String(c.checkpointId))?.location ?? "", at: c.verifiedAt, by: String(c.verifiedBy) })),
    })),
    meta: p.meta(total),
  };
}

export async function getTicketAdmin(id: string) {
  if (!Types.ObjectId.isValid(id)) throw notFound("Ticket");
  const raw = await Ticket.findById(id).lean();
  if (!raw) throw notFound("Ticket");
  const t = await withNames(raw);
  const participant = await Participant.findById(t.participantId).select("fullName participantCategory participantReference studentId department").lean();
  return { ...adminView(t), participant, checkIns: await checkInSummaries(t.registrationId) };
}
