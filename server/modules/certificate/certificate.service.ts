import "server-only";
import { Types } from "mongoose";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import QRCode from "qrcode";
import { env } from "@/server/config/env";
import { withTransaction } from "@/server/database/transaction";
import { enqueue } from "@/server/integrations/queue/outbox";
import { Certificate, CERTIFICATE_TYPES } from "@/server/models/certificate.model";
import { CheckIn } from "@/server/models/check-in.model";
import { Checkpoint } from "@/server/models/checkpoint.model";
import { Participant } from "@/server/models/participant.model";
import { Registration } from "@/server/models/registration.model";
import { Result, ResultSet } from "@/server/models/result.model";
import { Segment } from "@/server/models/segment.model";
import { SegmentRegistration } from "@/server/models/segment-registration.model";
import { Team } from "@/server/models/team.model";
import { User } from "@/server/models/user.model";
import { audit } from "@/server/modules/audit/audit.service";
import { currentEvent } from "@/server/modules/event/event.service";
import { notify } from "@/server/modules/notification/notification.service";
import type { Actor } from "@/server/security/authentication";
import { can, requirePermission } from "@/server/security/authorization";
import { decrypt, encrypt, hashToken, randomToken } from "@/server/security/token";
import { conflict, invalid, notFound } from "@/server/utils/errors";
import { nextReference } from "@/server/utils/identifiers";

type CertType = (typeof CERTIFICATE_TYPES)[number];
const aad = (id: Types.ObjectId | string) => `certificate:${id}`;
const verifyUrl = (token: string) => `${env().APP_URL}/api/v1/public/certificates/verify/${token}`;

/* ───────── eligibility ───────── */

type Candidate = { participantId: Types.ObjectId; segmentId: Types.ObjectId | null; title: string; award: string | null };

/**
 * Policies (nothing is automatic for every registration):
 *  participation – a confirmed registration and a scan at an entry checkpoint (verified attendance);
 *  competition   – a confirmed registration and an approved segment registration;
 *  winner / achievement – a member of a submission with an award in the segment's published results.
 * Special certificates have no rule to derive them from records, so they can't be generated.
 */
async function candidates(type: CertType, segment: { _id: Types.ObjectId; name: string } | null): Promise<Candidate[]> {
  const ev = await currentEvent();
  const confirmed = async (ids: Types.ObjectId[]) =>
    new Set((await Registration.find({ eventId: ev._id, participantId: { $in: ids }, registrationStatus: "confirmed" }).select("participantId").lean()).map((r) => String(r.participantId)));
  if (type === "participation") {
    const entries = await Checkpoint.find({ eventId: ev._id, type: "entry" }).select("_id").lean();
    const ids = await CheckIn.distinct("participantId", { eventId: ev._id, checkpointId: { $in: entries.map((e) => e._id) } });
    const ok = await confirmed(ids);
    return ids.filter((id) => ok.has(String(id))).map((participantId) => ({ participantId, segmentId: null, title: "Certificate of Participation", award: null }));
  }
  if (type === "competition") {
    const segs = segment ? [segment] : await Segment.find({ eventId: ev._id }).select("_id name").lean();
    const regs = await SegmentRegistration.find({ segmentId: { $in: segs.map((s) => s._id) }, status: "approved" }).select("participantId segmentId").lean();
    const ok = await confirmed(regs.map((r) => r.participantId));
    return regs.filter((r) => ok.has(String(r.participantId))).map((r) => ({
      participantId: r.participantId, segmentId: r.segmentId, title: `${segs.find((s) => s._id.equals(r.segmentId))!.name}: Certificate of Participation`, award: null,
    }));
  }
  if (type === "special") throw invalid("Special certificates have no eligibility rule to generate from yet.", [{ path: "category", message: "not generated from records" }]);
  if (!segment) throw invalid("Choose a segment.", [{ path: "segment", message: "required" }]);
  const set = await ResultSet.findOne({ segmentId: segment._id, status: "published" }).lean();
  if (!set) throw conflict(`${segment.name} results aren't published.`);
  const rows = await Result.find({ segmentId: segment._id, calculationVersion: set.publishedVersion, award: { $nin: [null, ""] } }).lean();
  const teams = await Team.find({ _id: { $in: rows.map((r) => r.teamId).filter(Boolean) } }).select("members").lean();
  return rows.flatMap((r) => {
    const people = r.teamId ? teams.find((t) => t._id.equals(r.teamId!))?.members.map((m) => m.participantId) ?? [] : r.participantId ? [r.participantId] : [];
    return people.map((participantId) => ({ participantId, segmentId: segment._id, title: `${segment.name}: ${r.award}`, award: r.award ?? null }));
  });
}

/** Creates "eligible" records for new candidates only; existing ones (any status) are left alone. */
export async function generateEligible(actorOrNull: Actor | null, type: CertType, segmentSlug: string | null, requestId: string) {
  const actor = requirePermission(actorOrNull, "certificate.issue");
  const ev = await currentEvent();
  const segment = segmentSlug ? await Segment.findOne({ eventId: ev._id, slug: segmentSlug }).select("_id name").lean() : null;
  if (segmentSlug && !segment) throw notFound("Segment");
  const list = await candidates(type, segment);
  return withTransaction(async (session) => {
    const existing = await Certificate.find({ certificateType: type, participantId: { $in: list.map((c) => c.participantId) } }).select("participantId segmentId").session(session).lean();
    const seen = new Set(existing.map((c) => `${c.participantId}:${c.segmentId ?? ""}`));
    let created = 0;
    for (const c of list) {
      const k = `${c.participantId}:${c.segmentId ?? ""}`;
      if (seen.has(k)) continue;
      seen.add(k);
      await Certificate.create([{ eventId: ev._id, participantId: c.participantId, segmentId: c.segmentId, certificateType: type, title: c.title, awardSnapshot: c.award, certificateReference: await nextReference("certificate", session) }], { session });
      created++;
    }
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: "certificate.generate", resourceType: "Certificate", resourceId: segment ? String(segment._id) : null, newState: { type, created }, requestId }, session);
    return { created };
  });
}

/* ───────── staff ───────── */

export async function listCertificatesAdmin(actorOrNull: Actor | null) {
  if (!can(actorOrNull, "certificate.issue") && !can(actorOrNull, "certificate.revoke")) requirePermission(actorOrNull, "certificate.issue");
  const ev = await currentEvent();
  const rows = await Certificate.find({ eventId: ev._id }).sort({ createdAt: -1 }).limit(5000).lean();
  const [people, segs] = await Promise.all([
    Participant.find({ _id: { $in: rows.map((r) => r.participantId) } }).select("fullName").lean(),
    Segment.find({ _id: { $in: rows.map((r) => r.segmentId).filter(Boolean) } }).select("slug").lean(),
  ]);
  return rows.map((r) => ({ ...dto(r, segs), name: people.find((p) => p._id.equals(r.participantId))?.fullName ?? "Participant" }));
}

const dto = (c: { _id: Types.ObjectId; certificateReference: string; participantId: Types.ObjectId; certificateType: string; segmentId?: Types.ObjectId | null; title: string; status: string; issuedAt?: Date | null; revokedReason?: string | null }, segs: { _id: Types.ObjectId; slug: string }[]) => ({
  id: String(c._id), reference: c.certificateReference, participantId: String(c.participantId), type: c.certificateType,
  segment: c.segmentId ? segs.find((s) => s._id.equals(c.segmentId!))?.slug ?? null : null, title: c.title, status: c.status, issuedAt: c.issuedAt ?? null,
});

const TRANSITIONS = {
  approved: { from: ["eligible"], perm: "certificate.issue" },
  issued: { from: ["approved"], perm: "certificate.issue" },
  revoked: { from: ["eligible", "approved", "issued"], perm: "certificate.revoke" },
} as const;

/** All or nothing. Issuing snapshots the recipient's name, creates the verification token and notifies them. */
export async function setCertificateStatus(actorOrNull: Actor | null, ids: string[], to: keyof typeof TRANSITIONS, reason: string | null, requestId: string) {
  const rule = TRANSITIONS[to];
  const actor = requirePermission(actorOrNull, rule.perm);
  if (to === "issued" && !env().ENABLE_CERTIFICATES) throw conflict("Certificate issuance is turned off on this server (ENABLE_CERTIFICATES).");
  if (to === "revoked" && !reason) throw invalid("Give a reason.", [{ path: "reason", message: "required" }]);
  return withTransaction(async (session) => {
    const certs = await Certificate.find({ _id: { $in: ids.filter((i) => Types.ObjectId.isValid(i)) } }).session(session).lean();
    if (certs.length !== new Set(ids).size) throw notFound("Certificate");
    const bad = certs.find((c) => !(rule.from as readonly string[]).includes(c.status));
    if (bad) throw conflict(`${bad.certificateReference} is ${bad.status}, so it can't be ${to}.`);
    const now = new Date();
    for (const c of certs) {
      let $set: Record<string, unknown> = { status: to };
      if (to === "approved") $set.approvedBy = actor.userId;
      if (to === "revoked") $set = { ...$set, revokedAt: now, revokedReason: reason };
      if (to === "issued") {
        // Awards must still be the published ones.
        if (c.awardSnapshot && !(await ResultSet.exists({ segmentId: c.segmentId, status: "published" }).session(session))) throw conflict(`${c.certificateReference}: the segment's results are no longer published.`);
        const p = await Participant.findById(c.participantId).select("fullName userId").session(session).lean();
        if (!p) throw notFound("Participant");
        const token = randomToken();
        $set = { ...$set, issuedBy: actor.userId, issuedAt: now, recipientNameSnapshot: p.fullName, verificationTokenHash: hashToken(token), verificationTokenCiphertext: encrypt(token, env().TICKET_ENCRYPTION_KEY, aad(c._id)) };
        await notify([p.userId], `certificate:${c._id}`, { type: "certificate", title: "Your certificate is ready", message: c.title, actionUrl: "/portal/certificates", resourceType: "Certificate", resourceId: String(c._id) }, session);
        const u = await User.findById(p.userId).select("email").session(session).lean();
        if (u) await enqueue("email.send", { to: u.email, template: "certificateIssued", vars: { name: p.fullName, title: c.title, url: `${env().APP_URL}/portal/certificates` } }, `email:certificate:${c._id}`, session);
      }
      const r = await Certificate.updateOne({ _id: c._id, status: c.status }, { $set }, { session });
      if (!r.modifiedCount) throw conflict("A certificate changed. Reload and try again.");
    }
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: `certificate.${to === "approved" ? "approve" : to === "issued" ? "issue" : "revoke"}`, resourceType: "Certificate", resourceId: null, newState: { ids, references: certs.map((c) => c.certificateReference) }, reason, requestId }, session);
    return { updated: certs.length };
  });
}

/* ───────── participants & public ───────── */

export async function myCertificates(participantId: Types.ObjectId) {
  const rows = await Certificate.find({ participantId }).sort({ createdAt: 1 }).lean();
  const segs = await Segment.find({ _id: { $in: rows.map((r) => r.segmentId).filter(Boolean) } }).select("slug").lean();
  return rows.map((r) => dto(r, segs));
}

const latin = (font: PDFFont, s: string) => [...s].filter((ch) => { try { font.encodeText(ch); return true; } catch { return false; } }).join("").trim();

/** Generated on demand from the issued snapshot. Only the owner, only while issued. */
export async function certificatePdf(participantId: Types.ObjectId, id: string) {
  if (!Types.ObjectId.isValid(id)) throw notFound("Certificate");
  const c = await Certificate.findOne({ _id: id, participantId }).select("+verificationTokenCiphertext").lean();
  if (!c) throw notFound("Certificate");
  if (c.status !== "issued" || !c.verificationTokenCiphertext) throw conflict("Only issued certificates can be downloaded.");
  const url = verifyUrl(decrypt(c.verificationTokenCiphertext, env().TICKET_ENCRYPTION_KEY, aad(c._id)));

  const doc = await PDFDocument.create();
  doc.setTitle(`SWE-DAY 2027 certificate ${c.certificateReference}`);
  const page = doc.addPage([842, 595]);
  const [regular, bold] = await Promise.all([doc.embedFont(StandardFonts.Helvetica), doc.embedFont(StandardFonts.HelveticaBold)]);
  const ink = rgb(0.08, 0.08, 0.1), blue = rgb(0.16, 0.27, 0.95), muted = rgb(0.42, 0.42, 0.46);
  const center = (s: string, y: number, size: number, font = regular, color = ink) => {
    const t = latin(font, s);
    page.drawText(t, { x: (842 - font.widthOfTextAtSize(t, size)) / 2, y, size, font, color });
  };
  page.drawRectangle({ x: 20, y: 20, width: 802, height: 555, borderColor: blue, borderWidth: 3 });
  page.drawRectangle({ x: 20, y: 20, width: 18, height: 555, color: rgb(1, 0.82, 0.2) });
  center("SWE-DAY 2027 - Department of Software Engineering, Daffodil International University", 500, 12, bold, blue);
  center(c.title, 430, 30, bold);
  center("This certifies that", 370, 14, regular, muted);
  center(c.recipientNameSnapshot ?? "", 320, 34, bold);
  center(c.awardSnapshot ? `was awarded "${c.awardSnapshot}" at SWE-DAY 2027.` : "took part in SWE-DAY 2027.", 280, 14, regular, muted);
  page.drawText(`Ref ${c.certificateReference}`, { x: 70, y: 70, size: 11, font: regular, color: muted });
  page.drawText(`Issued ${c.issuedAt!.toISOString().slice(0, 10)}`, { x: 70, y: 54, size: 11, font: regular, color: muted });
  page.drawText("Verify:", { x: 70, y: 38, size: 8, font: regular, color: muted });
  page.drawText(url, { x: 102, y: 38, size: 8, font: regular, color: muted });
  const qr = await doc.embedPng(await QRCode.toBuffer(url, { margin: 1, width: 240 }));
  page.drawImage(qr, { x: 700, y: 40, width: 90, height: 90 });
  return { bytes: await doc.save(), filename: `${c.certificateReference}.pdf` };
}

/** Minimum information, and only for a currently issued certificate. Revoked ones fail. */
export async function verifyCertificate(token: string) {
  const c = token.length >= 20 && token.length <= 100 ? await Certificate.findOne({ verificationTokenHash: { $eq: hashToken(token), $type: "string" } }).lean() : null;
  if (!c) throw notFound("Certificate");
  if (c.status !== "issued") return { valid: false as const, reference: c.certificateReference, status: c.status };
  return { valid: true as const, reference: c.certificateReference, recipientName: c.recipientNameSnapshot, title: c.title, issuedAt: c.issuedAt };
}
