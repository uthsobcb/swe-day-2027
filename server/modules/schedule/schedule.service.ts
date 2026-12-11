import "server-only";
import { ScheduleActivity } from "@/server/models/schedule.model";
import { Segment } from "@/server/models/segment.model";
import { Venue } from "@/server/models/venue.model";
import { currentEvent } from "@/server/modules/event/event.service";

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
