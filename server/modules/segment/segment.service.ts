import "server-only";
import type { Types } from "mongoose";
import { Segment } from "@/server/models/segment.model";
import { Venue } from "@/server/models/venue.model";
import { currentEvent, windowOpen } from "@/server/modules/event/event.service";
import { segmentRegistrationOpen } from "@/server/modules/registration/registration.service";
import { notFound } from "@/server/utils/errors";

type SegmentLean = Awaited<ReturnType<typeof loadPublished>>[number];
const loadPublished = (eventId: Types.ObjectId) => Segment.find({ eventId, publicationStatus: "published", lifecycleStatus: { $ne: "archived" } }).sort({ createdAt: 1, _id: 1 }).lean();

/** The public shape of a segment. Internal ids of staff, forms and rubrics are not exposed. */
export function segmentDto(s: SegmentLean, venueKeys: Map<string, string>, now = new Date()) {
  const regOpen = segmentRegistrationOpen(s, now);
  const subOpen = windowOpen(s.submissionsOpen, s.submissionOpensAt, s.submissionClosesAt, now);
  const closed = (closesAt: Date | null | undefined, open: boolean, flagged: boolean) => (open ? "open" : flagged || (closesAt && now >= closesAt) ? "closed" : "notOpen");
  return {
    id: String(s._id),
    slug: s.slug,
    name: s.name,
    shortName: s.shortName,
    shortDescription: s.shortDescription,
    description: s.description,
    category: s.category,
    accentColor: s.accentColor,
    accentColor2: s.accentColor2,
    illustration: s.illustration,
    workflow: s.workflow,
    participationType: s.participationType,
    eligibleCategories: s.eligibilityRules?.categories ?? [],
    team: { required: s.teamRequired, minimumSize: s.minimumTeamSize, maximumSize: s.maximumTeamSize },
    registration: {
      state: closed(s.registrationClosesAt, regOpen, s.lifecycleStatus === "registrationClosed" || ["active", "completed"].includes(s.lifecycleStatus)),
      opensAt: s.registrationOpensAt,
      closesAt: s.registrationClosesAt,
      capacity: s.participantCapacity,
      remaining: s.participantCapacity == null ? null : Math.max(0, s.participantCapacity - s.reservedCount),
      approvalRequired: s.approvalRequired,
    },
    submissions: { required: s.submissionRequired, state: closed(s.submissionClosesAt, subOpen, !s.submissionsOpen && !!s.submissionClosesAt), opensAt: s.submissionOpensAt, closesAt: s.submissionClosesAt },
    venues: s.venueIds.map((v) => venueKeys.get(String(v))).filter(Boolean) as string[],
    rules: s.rules,
    resources: s.resources.map((r) => ({ label: r.label, url: r.url })),
    externalUrl: s.externalUrl,
    fee: { amountMinorUnits: s.feeMinorUnits ?? 0, chargedOn: s.feeChargedOn ?? "registration" },
    lifecycleStatus: s.lifecycleStatus,
  };
}
export type SegmentDto = ReturnType<typeof segmentDto>;

export async function venueKeyMap(eventId: Types.ObjectId) {
  const vs = await Venue.find({ eventId }).select("key").lean();
  return new Map(vs.map((v) => [String(v._id), v.key]));
}

export async function listPublishedSegments() {
  const ev = await currentEvent();
  const [segs, keys] = await Promise.all([loadPublished(ev._id), venueKeyMap(ev._id)]);
  return segs.map((s) => segmentDto(s, keys));
}

export async function getPublishedSegment(slugOrId: string) {
  const ev = await currentEvent();
  const byId = /^[a-f\d]{24}$/i.test(slugOrId);
  const s = await Segment.findOne({ eventId: ev._id, publicationStatus: "published", ...(byId ? { _id: slugOrId } : { slug: slugOrId }) }).lean();
  if (!s) throw notFound("Segment");
  return segmentDto(s, await venueKeyMap(ev._id));
}

export async function listVenues() {
  const ev = await currentEvent();
  const vs = await Venue.find({ eventId: ev._id, status: "active" }).sort({ name: 1 }).lean();
  return vs.map((v) => ({ id: String(v._id), key: v.key, name: v.name, shortName: v.shortName, description: v.description, locationDetails: v.locationDetails, capacity: v.capacity }));
}
