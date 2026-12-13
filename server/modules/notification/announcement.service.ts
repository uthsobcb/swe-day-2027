import "server-only";
import { Types, type ClientSession } from "mongoose";
import { withTransaction } from "@/server/database/transaction";
import { Announcement, type AUDIENCES } from "@/server/models/announcement.model";
import { Participant } from "@/server/models/participant.model";
import { Registration } from "@/server/models/registration.model";
import { RoleAssignment } from "@/server/models/role-assignment.model";
import { Segment } from "@/server/models/segment.model";
import { SegmentRegistration } from "@/server/models/segment-registration.model";
import { Team } from "@/server/models/team.model";
import { audit } from "@/server/modules/audit/audit.service";
import { currentEvent } from "@/server/modules/event/event.service";
import type { Role } from "@/server/config/permissions";
import type { Actor } from "@/server/security/authentication";
import { can, requireActiveAccount, scopeOf } from "@/server/security/authorization";
import { conflict, forbidden, invalid, notFound } from "@/server/utils/errors";
import { notify } from "./notification.service";

type Audience = (typeof AUDIENCES)[number];
type Target = { audienceType: Audience; segmentId?: Types.ObjectId | string | null };
const STAFF: Role[] = ["superAdmin", "eventAdmin", "registrationManager", "financeManager", "segmentCoordinator", "contentManager"];
const VOLUNTEERS: Role[] = ["checkInVolunteer", "resourceVolunteer"];
const activeRole = () => ({ revokedAt: null, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] });
const LIVE_SEG_REG = ["pending", "approved"] as const;

/** The users an announcement reaches, from current records. */
export async function resolveAudience(t: Target, session?: ClientSession): Promise<Types.ObjectId[]> {
  const s = session ?? null;
  const seg = t.segmentId ? new Types.ObjectId(String(t.segmentId)) : null;
  const ofParticipants = async (ids: Types.ObjectId[]) => (await Participant.find({ _id: { $in: ids } }).select("userId").session(s).lean()).map((p) => p.userId);
  const ofRoles = async (roles: Role[]) =>
    (await RoleAssignment.find({ role: { $in: roles }, ...activeRole(), ...(seg && roles.includes("judge") ? { segmentIds: seg } : {}) }).select("userId").session(s).lean()).map((r) => r.userId);
  switch (t.audienceType) {
    case "all": {
      const ev = await currentEvent(session);
      return ofParticipants((await Registration.find({ eventId: ev._id, registrationStatus: { $in: ["pending", "confirmed"] } }).select("participantId").session(s).lean()).map((r) => r.participantId));
    }
    case "segment":
      return ofParticipants((await SegmentRegistration.find({ segmentId: seg, status: { $in: [...LIVE_SEG_REG] } }).select("participantId").session(s).lean()).map((r) => r.participantId));
    case "team_leaders":
      return ofParticipants((await Team.find({ status: { $ne: "disbanded" }, ...(seg ? { segmentId: seg } : {}) }).select("leaderParticipantId").session(s).lean()).map((t) => t.leaderParticipantId));
    case "judges":
      return ofRoles(["judge"]);
    case "volunteers":
      return ofRoles(VOLUNTEERS);
    case "staff":
      return ofRoles(STAFF);
  }
}

/**
 * Global announcement managers target anyone. Segment-scoped ones (coordinators) only their segments'
 * participants, team leaders and judges.
 */
function assertCanTarget(actorOrNull: Actor | null, t: Target) {
  const actor = requireActiveAccount(actorOrNull);
  const scope = scopeOf(actor, "announcement.manage", "segmentIds");
  if (scope === "all") return actor;
  if (!scope.length) throw forbidden();
  if (!["segment", "team_leaders", "judges"].includes(t.audienceType) || !t.segmentId || !scope.includes(String(t.segmentId))) throw forbidden("You can only announce to the segments you coordinate.");
  return actor;
}
const canSee = (actor: Actor | null, a: { segmentId?: Types.ObjectId | null }) =>
  can(actor, "announcement.manage", a.segmentId ? { segmentId: String(a.segmentId) } : {}) || (!!actor && scopeOf(actor, "announcement.manage", "segmentIds") === "all");

type Doc = NonNullable<Awaited<ReturnType<typeof loadDoc>>>;
const loadDoc = (id: string, session?: ClientSession) => (Types.ObjectId.isValid(id) ? Announcement.findById(id).session(session ?? null).lean() : null);
async function slugs(ids: (Types.ObjectId | null | undefined)[]) {
  return new Map((await Segment.find({ _id: { $in: ids.filter(Boolean) } }).select("slug").lean()).map((s) => [String(s._id), s.slug]));
}
const dto = (a: Doc, slug: Map<string, string>, staff = false) => ({
  id: String(a._id), title: a.title, message: a.message, priority: a.priority, audience: a.audienceType, segment: a.segmentId ? slug.get(String(a.segmentId)) ?? null : null,
  pinned: a.pinned, status: a.publicationStatus, scheduledAt: a.scheduledAt, publishedAt: a.publishedAt, expiresAt: a.expiresAt, createdAt: a.createdAt,
  ...(staff ? { createdBy: String(a.createdBy), recipientCount: a.recipientCount } : {}),
});

/* ───────── staff ───────── */

export async function listAnnouncementsAdmin(actorOrNull: Actor | null) {
  const actor = requireActiveAccount(actorOrNull);
  const scope = scopeOf(actor, "announcement.manage", "segmentIds");
  if (scope !== "all" && !scope.length) throw forbidden();
  const ev = await currentEvent();
  const rows = await Announcement.find({ eventId: ev._id, ...(scope === "all" ? {} : { segmentId: { $in: scope } }) }).sort({ createdAt: -1 }).limit(500).lean();
  const slug = await slugs(rows.map((r) => r.segmentId));
  return rows.map((r) => dto(r, slug, true));
}

export async function getAnnouncementAdmin(actor: Actor | null, id: string) {
  const a = await loadDoc(id);
  if (!a || !canSee(actor, a)) throw notFound("Announcement");
  return dto(a, await slugs([a.segmentId]), true);
}

export type AnnouncementInput = { title: string; message: string; priority: "normal" | "important" | "urgent"; audience: Audience; segment: string | null; pinned: boolean; expiresAt: string | null };

async function toFields(i: AnnouncementInput) {
  const ev = await currentEvent();
  let segmentId: Types.ObjectId | null = null;
  if (i.segment) {
    const seg = await Segment.findOne({ eventId: ev._id, slug: i.segment }).select("_id").lean();
    if (!seg) throw invalid("Unknown segment.", [{ path: "segment", message: "unknown" }]);
    segmentId = seg._id;
  }
  if (i.audience === "segment" && !segmentId) throw invalid("Choose a segment for this audience.", [{ path: "segment", message: "required" }]);
  if (["all", "volunteers", "staff"].includes(i.audience)) segmentId = null;
  if (i.expiresAt && new Date(i.expiresAt) <= new Date()) throw invalid("The expiry must be in the future.", [{ path: "expiresAt", message: "past" }]);
  return { eventId: ev._id, title: i.title, message: i.message, priority: i.priority, audienceType: i.audience, segmentId, pinned: i.pinned, expiresAt: i.expiresAt ? new Date(i.expiresAt) : null };
}

export async function createAnnouncement(actorOrNull: Actor | null, input: AnnouncementInput, requestId: string) {
  const fields = await toFields(input);
  const actor = assertCanTarget(actorOrNull, fields);
  return withTransaction(async (session) => {
    const [a] = await Announcement.create([{ ...fields, createdBy: actor.userId }], { session });
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: "announcement.create", resourceType: "Announcement", resourceId: String(a._id), newState: { title: a.title, audience: a.audienceType }, requestId }, session);
    return dto(a.toObject(), await slugs([a.segmentId]), true);
  });
}

/** Drafts and scheduled ones are editable. Published ones too (a correction), but the audience is fixed once notified. */
export async function updateAnnouncement(actorOrNull: Actor | null, id: string, input: AnnouncementInput, requestId: string) {
  const a = await loadDoc(id);
  if (!a || !canSee(actorOrNull, a)) throw notFound("Announcement");
  const fields = await toFields(input);
  const actor = assertCanTarget(actorOrNull, fields);
  if (a.publicationStatus === "archived") throw conflict("Restore isn't supported; create a new announcement.");
  if (a.publicationStatus === "published" && (fields.audienceType !== a.audienceType || String(fields.segmentId) !== String(a.segmentId))) throw conflict("A published announcement's audience can't change. Archive it and post a new one.");
  return withTransaction(async (session) => {
    const r = await Announcement.updateOne({ _id: a._id, publicationStatus: a.publicationStatus, updatedAt: a.updatedAt }, { $set: { ...fields, updatedBy: actor.userId } }, { session });
    if (!r.modifiedCount) throw conflict("This announcement changed. Reload and try again.");
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: "announcement.update", resourceType: "Announcement", resourceId: id, previousState: { title: a.title, message: a.message }, newState: { title: fields.title, message: fields.message }, requestId }, session);
    return dto((await loadDoc(id, session))!, await slugs([fields.segmentId]), true);
  });
}

/** Marks it published and notifies its audience, in one transaction. Idempotent per announcement. */
async function publishNow(a: Doc, from: ("draft" | "scheduled")[], session: ClientSession) {
  const now = new Date();
  const r = await Announcement.updateOne({ _id: a._id, publicationStatus: { $in: from } }, { $set: { publicationStatus: "published", publishedAt: now, scheduledAt: null } }, { session });
  if (!r.modifiedCount) return false;
  const users = await resolveAudience(a, session);
  await notify(users, `announcement:${a._id}`, { type: "announcement", priority: a.priority, title: a.title, message: a.message.slice(0, 2000), actionUrl: "/portal/notifications", resourceType: "Announcement", resourceId: String(a._id) }, session);
  await Announcement.updateOne({ _id: a._id }, { $set: { recipientCount: users.length } }, { session });
  return true;
}

export async function setAnnouncementStatus(actorOrNull: Actor | null, id: string, action: "publish" | "schedule" | "archive" | "unschedule", at: string | null, requestId: string) {
  const a = await loadDoc(id);
  if (!a || !canSee(actorOrNull, a)) throw notFound("Announcement");
  const actor = assertCanTarget(actorOrNull, a);
  return withTransaction(async (session) => {
    if (action === "publish") {
      if (!(await publishNow(a, ["draft", "scheduled"], session))) throw conflict(`A ${a.publicationStatus} announcement can't be published.`);
    } else if (action === "schedule") {
      if (!at || new Date(at) <= new Date()) throw invalid("Choose a time in the future.", [{ path: "at", message: "must be in the future" }]);
      const r = await Announcement.updateOne({ _id: a._id, publicationStatus: { $in: ["draft", "scheduled"] } }, { $set: { publicationStatus: "scheduled", scheduledAt: new Date(at) } }, { session });
      if (!r.modifiedCount) throw conflict(`A ${a.publicationStatus} announcement can't be scheduled.`);
    } else if (action === "unschedule") {
      const r = await Announcement.updateOne({ _id: a._id, publicationStatus: "scheduled" }, { $set: { publicationStatus: "draft", scheduledAt: null } }, { session });
      if (!r.modifiedCount) throw conflict("Only a scheduled announcement can go back to draft.");
    } else {
      const r = await Announcement.updateOne({ _id: a._id, publicationStatus: { $ne: "archived" } }, { $set: { publicationStatus: "archived", pinned: false } }, { session });
      if (!r.modifiedCount) throw conflict("Already archived.");
    }
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: `announcement.${action}`, resourceType: "Announcement", resourceId: id, previousState: { status: a.publicationStatus }, newState: { at }, requestId }, session);
  });
}

export async function audienceCount(actorOrNull: Actor | null, audience: Audience, segment: string | null) {
  const ev = await currentEvent();
  const seg = segment ? await Segment.findOne({ eventId: ev._id, slug: segment }).select("_id").lean() : null;
  if (segment && !seg) throw notFound("Segment");
  const t = { audienceType: audience, segmentId: seg?._id ?? null };
  assertCanTarget(actorOrNull, t);
  return new Set((await resolveAudience(t)).map(String)).size;
}

/** Cron: publishes scheduled announcements that are due. Each claim is its own transaction, so a failure doesn't block the rest. */
export async function publishDueAnnouncements(limit = 20) {
  const due = await Announcement.find({ publicationStatus: "scheduled", scheduledAt: { $lte: new Date() } }).sort({ scheduledAt: 1 }).limit(limit).lean();
  let published = 0;
  for (const a of due) if (await withTransaction((session) => publishNow(a, ["scheduled"], session))) published++;
  return { published };
}

/* ───────── readers ───────── */

/** Published, unexpired announcements whose audience currently includes this user. */
export async function announcementsFor(userId: string) {
  const ev = await currentEvent();
  const uid = new Types.ObjectId(userId);
  const [p, roles] = await Promise.all([Participant.findOne({ userId: uid }).select("_id").lean(), RoleAssignment.find({ userId: uid, ...activeRole() }).select("role segmentIds").lean()]);
  const or: Record<string, unknown>[] = [];
  if (p) {
    const [reg, segRegs, led] = await Promise.all([
      Registration.exists({ participantId: p._id, eventId: ev._id, registrationStatus: { $in: ["pending", "confirmed"] } }),
      SegmentRegistration.find({ participantId: p._id, status: { $in: [...LIVE_SEG_REG] } }).select("segmentId").lean(),
      Team.find({ leaderParticipantId: p._id, status: { $ne: "disbanded" } }).select("segmentId").lean(),
    ]);
    if (reg) or.push({ audienceType: "all" });
    if (segRegs.length) or.push({ audienceType: "segment", segmentId: { $in: segRegs.map((s) => s.segmentId) } });
    if (led.length) or.push({ audienceType: "team_leaders", segmentId: { $in: [null, ...led.map((t) => t.segmentId)] } });
  }
  const judgeSegs = roles.filter((r) => r.role === "judge").flatMap((r) => r.segmentIds);
  if (judgeSegs.length) or.push({ audienceType: "judges", segmentId: { $in: [null, ...judgeSegs] } });
  if (roles.some((r) => VOLUNTEERS.includes(r.role))) or.push({ audienceType: "volunteers" });
  if (roles.some((r) => STAFF.includes(r.role))) or.push({ audienceType: "staff" });
  if (!or.length) return [];
  const now = new Date();
  const rows = await Announcement.find({ eventId: ev._id, publicationStatus: "published", $and: [{ $or: or }, { $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] }] }).sort({ pinned: -1, publishedAt: -1 }).limit(50).lean();
  const slug = await slugs(rows.map((r) => r.segmentId));
  return rows.map((r) => dto(r, slug));
}

/** Public: only announcements for everyone. */
export async function publicAnnouncements() {
  const ev = await currentEvent();
  const now = new Date();
  const rows = await Announcement.find({ eventId: ev._id, publicationStatus: "published", audienceType: "all", $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] }).sort({ pinned: -1, publishedAt: -1 }).limit(20).lean();
  return rows.map((r) => ({ id: String(r._id), title: r.title, message: r.message, priority: r.priority, pinned: r.pinned, publishedAt: r.publishedAt }));
}
