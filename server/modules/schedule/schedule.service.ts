import "server-only";
import type { Types } from "mongoose";
import { z } from "zod";
import { withTransaction } from "@/server/database/transaction";
import { Participant } from "@/server/models/participant.model";
import { audit } from "@/server/modules/audit/audit.service";
import { resolveAudience } from "@/server/modules/notification/announcement.service";
import { notify } from "@/server/modules/notification/notification.service";
import type { Actor } from "@/server/security/authentication";
import { requirePermission } from "@/server/security/authorization";
import { conflict, invalid, notFound } from "@/server/utils/errors";
import { ScheduleActivity } from "@/server/models/schedule.model";
import { Segment } from "@/server/models/segment.model";
import { Venue } from "@/server/models/venue.model";
import { currentEvent, atEventTime } from "@/server/modules/event/event.service";

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export type ScheduleItem = Awaited<ReturnType<typeof listPublishedSchedule>>[number];

/** Published activities, with segment slugs and venue keys resolved. One query per collection. */
export async function listPublishedSchedule() {
  const ev = await currentEvent();
  const [acts, segs, venues] = await Promise.all([
    ScheduleActivity.find({ eventId: ev._id, publicationStatus: "published" }).sort({ localStartTime: 1, localEndTime: 1, key: 1 }).lean(),
    Segment.find({ eventId: ev._id }).select("slug").lean(),
    Venue.find({ eventId: ev._id }).select("key").lean(),
  ]);
  const seg = new Map(segs.map((s) => [String(s._id), s.slug]));
  const ven = new Map(venues.map((v) => [String(v._id), v.key]));
  return acts.map((a) => ({
    id: String(a._id),
    key: a.key,
    title: a.title,
    description: a.description,
    localStartTime: a.localStartTime,
    localEndTime: a.localEndTime,
    startsAt: a.startsAt,
    endsAt: a.endsAt,
    timezone: a.timezone,
    category: a.category,
    segments: a.segmentIds.map((id) => seg.get(String(id))).filter(Boolean) as string[],
    venues: a.venueIds.map((id) => ven.get(String(id))).filter(Boolean) as string[],
  }));
}

/**
 * Pairs of the participant's activities that overlap in time and belong to different segments
 * (a competition overlapping its own finals slot is not a clash). Reported, never auto-resolved.
 */
export function findConflicts(items: Pick<ScheduleItem, "id" | "localStartTime" | "localEndTime" | "segments">[]) {
  const out: [string, string][] = [];
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      if (a.segments.some((s) => b.segments.includes(s))) continue;
      if (toMin(a.localStartTime) < toMin(b.localEndTime) && toMin(b.localStartTime) < toMin(a.localEndTime)) out.push([a.id, b.id]);
    }
  return out;
}

/* ───────── admin editing ───────── */

const CATEGORIES = ["ceremony", "competition", "research", "career", "sports", "entertainment", "logistics"] as const;
export const activitySchema = z.strictObject({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(2000).default(""),
  localStartTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  localEndTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  category: z.enum(CATEGORIES),
  venues: z.array(z.string().max(40)).max(10).default([]),
  segments: z.array(z.string().max(80)).max(20).default([]),
}).refine((a) => toMin(a.localEndTime) > toMin(a.localStartTime), { path: ["localEndTime"], message: "must be after the start" });
export const scheduleStatusSchema = z.strictObject({ status: z.enum(["draft", "published"]) });
export const activityKey = z.string().regex(/^[a-z0-9][a-z0-9-]{0,59}$/i, "Use letters, digits and dashes.");

// ponytail: schedule editing reuses segment.publish (event admins); add a schedule.manage permission if content staff need it.
const requireScheduleAdmin = (actor: Actor | null) => requirePermission(actor, "segment.publish");

/** Every activity that isn't deleted, drafts included. */
export async function listScheduleAdmin(actor: Actor | null) {
  requireScheduleAdmin(actor);
  const ev = await currentEvent();
  const [acts, segs, venues] = await Promise.all([
    ScheduleActivity.find({ eventId: ev._id, publicationStatus: { $ne: "archived" } }).sort({ localStartTime: 1, key: 1 }).lean(),
    Segment.find({ eventId: ev._id }).select("slug").lean(),
    Venue.find({ eventId: ev._id }).select("key").lean(),
  ]);
  const seg = new Map(segs.map((s) => [String(s._id), s.slug]));
  const ven = new Map(venues.map((v) => [String(v._id), v.key]));
  return acts.map((a) => ({
    id: String(a._id), key: a.key, title: a.title, description: a.description, localStartTime: a.localStartTime, localEndTime: a.localEndTime, category: a.category,
    status: a.publicationStatus, segments: a.segmentIds.map((id) => seg.get(String(id))).filter(Boolean) as string[], venues: a.venueIds.map((id) => ven.get(String(id))).filter(Boolean) as string[],
  }));
}

/**
 * Creates (as a draft) or updates an activity by key. Edits to a published activity go live at once;
 * "publish schedule" publishes drafts and tells participants.
 */
export async function saveActivity(actorOrNull: Actor | null, key: string, input: z.infer<typeof activitySchema>, requestId: string) {
  const actor = requireScheduleAdmin(actorOrNull);
  const ev = await currentEvent();
  const [segs, venues] = await Promise.all([
    Segment.find({ eventId: ev._id, slug: { $in: input.segments } }).select("_id").lean(),
    Venue.find({ eventId: ev._id, key: { $in: input.venues } }).select("_id").lean(),
  ]);
  if (segs.length !== new Set(input.segments).size) throw invalid("Unknown segment.", [{ path: "segments", message: "unknown" }]);
  if (venues.length !== new Set(input.venues).size) throw invalid("Unknown venue.", [{ path: "venues", message: "unknown" }]);
  const fields = {
    title: input.title, description: input.description, localStartTime: input.localStartTime, localEndTime: input.localEndTime, category: input.category, segmentIds: segs.map((s) => s._id), venueIds: venues.map((v) => v._id),
    startsAt: ev.eventDate ? atEventTime(ev.eventDate, input.localStartTime) : null,
    endsAt: ev.eventDate ? atEventTime(ev.eventDate, input.localEndTime) : null,
  };
  return withTransaction(async (session) => {
    const before = await ScheduleActivity.findOne({ eventId: ev._id, key }).session(session).lean();
    if (before?.publicationStatus === "archived") throw conflict("That activity was deleted. Use a new one.");
    await ScheduleActivity.updateOne({ eventId: ev._id, key }, { $set: fields, $setOnInsert: { publicationStatus: "draft" } }, { upsert: true, session });
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: before ? "schedule.update" : "schedule.create", resourceType: "ScheduleActivity", resourceId: key, previousState: before && { title: before.title, localStartTime: before.localStartTime, localEndTime: before.localEndTime }, newState: { title: fields.title, localStartTime: fields.localStartTime, localEndTime: fields.localEndTime }, requestId }, session);
    return { key, live: before?.publicationStatus === "published" };
  });
}

/** Soft delete: archived activities leave every list but stay in the audit trail. */
export async function deleteActivity(actorOrNull: Actor | null, key: string, requestId: string) {
  const actor = requireScheduleAdmin(actorOrNull);
  const ev = await currentEvent();
  await withTransaction(async (session) => {
    const r = await ScheduleActivity.updateOne({ eventId: ev._id, key, publicationStatus: { $ne: "archived" } }, { $set: { publicationStatus: "archived" } }, { session });
    if (!r.modifiedCount) throw notFound("Activity");
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: "schedule.delete", resourceType: "ScheduleActivity", resourceId: key, requestId }, session);
  });
}

/** published: every draft goes live and registered participants are told. draft: the whole schedule is hidden. */
export async function setScheduleStatus(actorOrNull: Actor | null, to: "draft" | "published", requestId: string) {
  const actor = requireScheduleAdmin(actorOrNull);
  const ev = await currentEvent();
  return withTransaction(async (session) => {
    const [from, status] = to === "published" ? (["draft", "published"] as const) : (["published", "draft"] as const);
    const r = await ScheduleActivity.updateMany({ eventId: ev._id, publicationStatus: from }, { $set: { publicationStatus: status } }, { session });
    if (to === "published" && r.modifiedCount) {
      const users = await resolveAudience({ audienceType: "all" }, session);
      await notify(users, `schedule:${Date.now()}`, { type: "schedule", title: "The schedule was updated", message: "Check the times and venues for your segments.", actionUrl: "/portal/schedule" }, session);
    }
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: `schedule.${to === "published" ? "publish" : "unpublish"}`, resourceType: "ScheduleActivity", resourceId: null, newState: { changed: r.modifiedCount }, requestId }, session);
    return { changed: r.modifiedCount };
  });
}

/* ───────── favourites ───────── */

export async function favorites(participantId: Types.ObjectId) {
  return (await Participant.findById(participantId).select("favoriteActivityKeys").lean())?.favoriteActivityKeys ?? [];
}

/** Toggles a published activity in the participant's favourites. */
export async function toggleFavorite(participantId: Types.ObjectId, key: string) {
  const ev = await currentEvent();
  const has = await Participant.exists({ _id: participantId, favoriteActivityKeys: key });
  if (!has && !(await ScheduleActivity.exists({ eventId: ev._id, key, publicationStatus: "published" }))) throw notFound("Activity");
  await Participant.updateOne({ _id: participantId }, has ? { $pull: { favoriteActivityKeys: key } } : { $addToSet: { favoriteActivityKeys: key } });
  return favorites(participantId);
}
