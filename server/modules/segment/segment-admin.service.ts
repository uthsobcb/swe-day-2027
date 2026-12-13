import "server-only";
import { Types } from "mongoose";
import { withTransaction } from "@/server/database/transaction";
import { RoleAssignment } from "@/server/models/role-assignment.model";
import { Segment } from "@/server/models/segment.model";
import { SubmissionForm } from "@/server/models/submission-form.model";
import { Team } from "@/server/models/team.model";
import { Venue } from "@/server/models/venue.model";
import { audit } from "@/server/modules/audit/audit.service";
import { currentEvent } from "@/server/modules/event/event.service";
import type { Actor } from "@/server/security/authentication";
import { can, requirePermission, scopeOf } from "@/server/security/authorization";
import { conflict, invalid, notFound } from "@/server/utils/errors";
import { segmentDto, venueKeyMap } from "./segment.service";
import type { CreateSegmentInput, SegmentPatch } from "./segment.schemas";

type SegmentDoc = NonNullable<Awaited<ReturnType<typeof loadAny>>>;
type Window = "notOpen" | "open" | "closed";

async function loadAny(idOrSlug: string) {
  const ev = await currentEvent();
  const byId = Types.ObjectId.isValid(idOrSlug) && /^[a-f\d]{24}$/i.test(idOrSlug);
  return Segment.findOne({ eventId: ev._id, ...(byId ? { _id: idOrSlug } : { slug: idOrSlug }) }).lean();
}

/** Staff view: the public shape plus publication state and who is assigned to it. */
async function adminDtos(segs: SegmentDoc[]) {
  if (!segs.length) return [];
  const [keys, staff] = await Promise.all([
    venueKeyMap(segs[0].eventId),
    RoleAssignment.find({ role: { $in: ["segmentCoordinator", "judge"] }, revokedAt: null, segmentIds: { $in: segs.map((s) => s._id) } }).select("userId role segmentIds").lean(),
  ]);
  return segs.map((s) => {
    const on = (role: string) => [...new Set(staff.filter((a) => a.role === role && a.segmentIds.some((id) => id.equals(s._id))).map((a) => String(a.userId)))];
    return { ...segmentDto(s, keys), publicationStatus: s.publicationStatus, reservedCount: s.reservedCount, coordinatorIds: on("segmentCoordinator"), judgeIds: on("judge") };
  });
}
export type AdminSegmentDto = Awaited<ReturnType<typeof adminDtos>>[number];

/** Every segment, drafts and archived included, limited to the segments the caller may configure. */
export async function listSegmentsAdmin(actor: Actor) {
  const scope = scopeOf(actor, "segment.update", "segmentIds");
  const ev = await currentEvent();
  const segs = await Segment.find({ eventId: ev._id, ...(scope === "all" ? {} : { _id: { $in: scope } }) }).sort({ createdAt: 1, _id: 1 }).lean();
  return adminDtos(segs);
}

export async function getSegmentAdmin(actor: Actor | null, idOrSlug: string) {
  const seg = await loadAny(idOrSlug);
  if (!seg || !can(actor, "segment.update", { segmentId: String(seg._id) })) throw notFound("Segment");
  return (await adminDtos([seg]))[0];
}

/* ───────── create / duplicate ───────── */

export async function createSegment(actorOrNull: Actor | null, input: CreateSegmentInput, requestId: string) {
  const actor = requirePermission(actorOrNull, "segment.create");
  const ev = await currentEvent();
  const id = await withTransaction(async (session) => {
    const [seg] = await Segment.create(
      [{
        eventId: ev._id, slug: input.slug, name: input.name, shortName: input.shortName, category: input.category, accentColor: input.accentColor, description: input.description,
        workflow: input.workflow, participantCapacity: input.capacity,
        // Team-based is a format choice; sizes stay unset until organizers announce them.
        ...(input.teamBased ? { participationType: "team", teamRequired: true } : {}),
        createdBy: actor.userId,
      }],
      { session },
    );
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: "segment.create", resourceType: "Segment", resourceId: String(seg._id), newState: input, requestId }, session);
    return seg._id;
  });
  return getSegmentAdmin(actor, String(id));
}

const COPIED = [
  "category", "accentColor", "accentColor2", "illustration", "workflow", "participationType", "eligibilityRules", "registrationRequired", "approvalRequired",
  "participantCapacity", "teamCapacity", "minimumTeamSize", "maximumTeamSize", "teamRequired", "submissionRequired", "venueIds", "rules", "resources", "externalUrl",
  "shortDescription", "description",
] as const;

/** Copies configuration (and the form's fields, as a draft) into a new unpublished segment. No registrations, dates or fees. */
export async function duplicateSegment(actorOrNull: Actor | null, idOrSlug: string, requestId: string) {
  const actor = requirePermission(actorOrNull, "segment.create");
  const src = await loadAny(idOrSlug);
  if (!src) throw notFound("Segment");
  let slug = `${src.slug}-copy`.slice(0, 55);
  for (let i = 2; await Segment.exists({ eventId: src.eventId, slug }); i++) slug = `${src.slug.slice(0, 50)}-copy-${i}`;
  const id = await withTransaction(async (session) => {
    const [seg] = await Segment.create(
      [{ eventId: src.eventId, slug, name: `${src.name} (copy)`.slice(0, 120), shortName: src.shortName, ...Object.fromEntries(COPIED.map((k) => [k, src[k]])), createdBy: actor.userId }],
      { session },
    );
    const form = await SubmissionForm.findOne({ segmentId: src._id }).session(session).lean();
    if (form?.fields.length) {
      const [copy] = await SubmissionForm.create([{ eventId: src.eventId, segmentId: seg._id, fields: form.fields, updatedBy: actor.userId }], { session });
      await Segment.updateOne({ _id: seg._id }, { $set: { submissionFormId: copy._id } }, { session });
    }
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: "segment.duplicate", resourceType: "Segment", resourceId: String(seg._id), previousState: { from: src.slug }, newState: { slug }, requestId }, session);
    return seg._id;
  });
  return getSegmentAdmin(actor, String(id));
}

/* ───────── update ───────── */

const sameDate = (a: Date | null | undefined, b: string | null | undefined) => (a ? a.toISOString() : null) === (b ? new Date(b).toISOString() : null);

/**
 * Applies only what differs from the current state, so the settings page can send its whole form.
 * Publication and archiving need segment.publish; everything else segment.update for this segment.
 */
export async function updateSegment(actorOrNull: Actor | null, idOrSlug: string, patch: SegmentPatch, reason: string | null, requestId: string) {
  const seg = await loadAny(idOrSlug);
  if (!seg || !can(actorOrNull, "segment.update", { segmentId: String(seg._id) })) throw notFound("Segment");
  const segmentId = String(seg._id);
  const actor = requirePermission(actorOrNull, "segment.update", { segmentId });
  const [cur] = await adminDtos([seg]);
  const now = new Date();
  const set: Record<string, unknown> = {};
  const changed: string[] = [];
  const mark = (key: string) => changed.push(key);

  if (patch.coordinatorIds && [...patch.coordinatorIds].sort().join() !== [...cur.coordinatorIds].sort().join()) throw invalid("Assign coordinators on the Staff page.");
  if (patch.judgeIds && [...patch.judgeIds].sort().join() !== [...cur.judgeIds].sort().join()) throw invalid("Assign judges on the Staff page.");

  if (patch.capacity !== undefined && patch.capacity !== seg.participantCapacity) {
    if (patch.capacity !== null && patch.capacity < seg.reservedCount) throw conflict(`${seg.reservedCount} places are already taken; capacity can't go below that.`);
    set.participantCapacity = patch.capacity;
    mark("capacity");
  }
  if (patch.registrationDeadline !== undefined && !sameDate(seg.registrationClosesAt, patch.registrationDeadline)) {
    set.registrationClosesAt = patch.registrationDeadline ? new Date(patch.registrationDeadline) : null;
    mark("registrationDeadline");
  }
  if (patch.submissionDeadline !== undefined && !sameDate(seg.submissionClosesAt, patch.submissionDeadline)) {
    set.submissionClosesAt = patch.submissionDeadline ? new Date(patch.submissionDeadline) : null;
    mark("submissionDeadline");
  }
  for (const k of ["externalUrl", "workflow"] as const) {
    if (patch[k] !== undefined && patch[k] !== seg[k]) {
      set[k] = patch[k];
      mark(k);
    }
  }

  const activeTeams = { segmentId: seg._id, status: { $ne: "disbanded" as const } };
  const teamBasedNow = !!seg.teamRequired || seg.participationType === "team" || seg.participationType === "both";
  if (patch.teamBased !== undefined && patch.teamBased !== teamBasedNow) {
    if (!patch.teamBased && (await Team.exists(activeTeams))) throw conflict("Teams already exist in this segment.");
    Object.assign(set, patch.teamBased ? { participationType: "team", teamRequired: true } : { participationType: "individual", teamRequired: false, maximumTeamSize: null });
    mark("teamBased");
  }
  if (patch.teamMax !== undefined && patch.teamMax !== seg.maximumTeamSize && (patch.teamBased ?? teamBasedNow)) {
    if (patch.teamMax !== null && (await Team.exists({ ...activeTeams, [`members.${patch.teamMax}`]: { $exists: true } }))) throw conflict(`A team already has more than ${patch.teamMax} members.`);
    set.maximumTeamSize = patch.teamMax;
    mark("teamMax");
  }
  if (patch.venueIds !== undefined && [...patch.venueIds].sort().join() !== [...cur.venues].sort().join()) {
    const venues = await Venue.find({ eventId: seg.eventId, key: { $in: patch.venueIds } }).select("_id key").lean();
    if (venues.length !== new Set(patch.venueIds).size) throw invalid("Unknown venue.");
    set.venueIds = venues.map((v) => v._id);
    mark("venues");
  }

  // Lifecycle. Opening a window whose deadline already passed would look open but accept nothing.
  const regCloses = "registrationClosesAt" in set ? (set.registrationClosesAt as Date | null) : seg.registrationClosesAt;
  const subCloses = "submissionClosesAt" in set ? (set.submissionClosesAt as Date | null) : seg.submissionClosesAt;
  if (patch.registration !== undefined && patch.registration !== (cur.registration.state as Window)) {
    if (patch.registration === "open" && regCloses && regCloses <= now) throw conflict("The registration deadline has passed. Move it first.");
    set.lifecycleStatus = { open: "registrationOpen", closed: "registrationClosed", notOpen: "upcoming" }[patch.registration];
    mark("registration");
  }
  if (patch.submissions !== undefined && patch.submissions !== (cur.submissions.state as Window)) {
    if (patch.submissions === "open" && subCloses && subCloses <= now) throw conflict("The submission deadline has passed. Move it first.");
    set.submissionsOpen = patch.submissions === "open";
    // Closing ends the window now, which also freezes team membership.
    if (patch.submissions === "closed" && (!subCloses || subCloses > now)) set.submissionClosesAt = now;
    if (patch.submissions === "notOpen" && subCloses && subCloses <= now) set.submissionClosesAt = null;
    mark("submissions");
  }
  if (patch.archived !== undefined && patch.archived !== (seg.lifecycleStatus === "archived")) {
    set.lifecycleStatus = patch.archived ? "archived" : "upcoming";
    if (patch.archived) set.publicationStatus = "draft";
    mark("archived");
  } else if (patch.published !== undefined && patch.published !== (seg.publicationStatus === "published")) {
    if (seg.lifecycleStatus === "archived") throw conflict("Restore the segment before publishing it.");
    set.publicationStatus = patch.published ? "published" : "draft";
    if (patch.published && seg.lifecycleStatus === "draft" && !set.lifecycleStatus) set.lifecycleStatus = "upcoming";
    mark("published");
  }

  if (!changed.length) return cur;
  if (changed.includes("published") || changed.includes("archived")) requirePermission(actor, "segment.publish", { segmentId });
  if (!reason && changed.some((k) => k !== "published")) throw invalid("Give a reason for this change.", [{ path: "reason", message: "required" }]);

  await withTransaction(async (session) => {
    // ponytail: last write wins per field between two editors; registrations bump this document constantly,
    // so an updatedAt guard would refuse most saves during a busy window. Capacity stays guarded.
    const filter: Record<string, unknown> = { _id: seg._id };
    if (set.participantCapacity != null) filter.reservedCount = { $lte: set.participantCapacity };
    const r = await Segment.updateOne(filter, { $set: set }, { session });
    if (!r.matchedCount) throw conflict("More places were taken meanwhile. Reload and try again.");
    const before = Object.fromEntries(Object.keys(set).map((k) => [k, seg[k as keyof typeof seg] ?? null]));
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: "segment.update", resourceType: "Segment", resourceId: segmentId, previousState: before, newState: set, reason, requestId }, session);
  });
  return getSegmentAdmin(actor, segmentId);
}
