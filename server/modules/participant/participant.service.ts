import "server-only";
import { Types } from "mongoose";
import { withTransaction } from "@/server/database/transaction";
import { Participant } from "@/server/models/participant.model";
import { Registration } from "@/server/models/registration.model";
import { Segment } from "@/server/models/segment.model";
import { SegmentRegistration } from "@/server/models/segment-registration.model";
import { User } from "@/server/models/user.model";
import { audit } from "@/server/modules/audit/audit.service";
import { currentEvent } from "@/server/modules/event/event.service";
import { findConflicts, listPublishedSchedule } from "@/server/modules/schedule/schedule.service";
import { conflict, notFound } from "@/server/utils/errors";
import type { ParticipantProfileUpdate } from "./participant.schemas";

/** Fields that identify the person. Locked once organizers have verified the registration. */
export const IDENTITY_FIELDS = ["fullName", "studentId", "university", "participantCategory"] as const;

export async function participantForUser(userId: string) {
  const p = await Participant.findOne({ userId }).lean();
  if (!p) throw notFound("Participant profile");
  return p;
}

export async function getMyProfile(userId: string) {
  const [p, user] = await Promise.all([participantForUser(userId), User.findById(userId).select("email emailVerifiedAt accountStatus").lean()]);
  const ev = await currentEvent();
  const reg = await Registration.findOne({ eventId: ev._id, participantId: p._id }).sort({ createdAt: -1 }).select("verificationStatus registrationStatus").lean();
  const identityLocked = reg?.verificationStatus === "verified" && reg.registrationStatus !== "cancelled";
  return { ...p, email: user?.email, emailVerified: !!user?.emailVerifiedAt, accountStatus: user?.accountStatus, identityLocked };
}

export async function updateMyProfile(userId: string, patch: ParticipantProfileUpdate, requestId: string) {
  const current = await getMyProfile(userId);
  const touchesIdentity = IDENTITY_FIELDS.some((f) => f in patch && patch[f as keyof typeof patch] !== current[f]);
  if (touchesIdentity && current.identityLocked) {
    throw conflict("Your identity details are verified. Contact the registration desk to correct them.", IDENTITY_FIELDS.filter((f) => f in patch).map((f) => ({ path: f, message: "locked after verification" })));
  }
  const set: Record<string, unknown> = { ...patch };
  if (patch.university) set.universityKey = patch.university.trim().toLowerCase();
  await withTransaction(async (session) => {
    await Participant.updateOne({ _id: current._id }, { $set: set }, { session, runValidators: true });
    await audit({ actorId: userId, actorRole: "participant", action: "participant.update_profile", resourceType: "Participant", resourceId: String(current._id), previousState: Object.fromEntries(Object.keys(patch).map((k) => [k, current[k as keyof typeof current]])), newState: patch, requestId }, session);
  });
  return getMyProfile(userId);
}

/** The participant's segment registrations joined with the segment's public fields. */
export async function mySegments(participantId: Types.ObjectId | string) {
  const srs = await SegmentRegistration.find({ participantId }).sort({ registeredAt: 1 }).lean();
  const segs = await Segment.find({ _id: { $in: srs.map((s) => s.segmentId) } }).select("slug name shortName category accentColor accentColor2 workflow participationType submissionClosesAt registrationClosesAt").lean();
  const byId = new Map(segs.map((s) => [String(s._id), s]));
  return srs.map((sr) => ({
    id: String(sr._id),
    status: sr.status,
    registeredAt: sr.registeredAt,
    approvedAt: sr.approvedAt,
    rulesAcknowledgedAt: sr.rulesAcknowledgedAt,
    teamId: sr.teamId,
    segment: byId.get(String(sr.segmentId)),
  }));
}

export async function myRegistrations(participantId: Types.ObjectId | string) {
  return Registration.find({ participantId }).sort({ createdAt: -1 }).select("-__v -holdsSeat").lean();
}

export async function mySchedule(participantId: Types.ObjectId | string) {
  const [all, segs] = await Promise.all([listPublishedSchedule(), mySegments(participantId)]);
  const mine = new Set(segs.filter((s) => s.status === "pending" || s.status === "approved").map((s) => s.segment?.slug));
  const relevant = all.filter((a) => a.segments.length === 0 || a.segments.some((s) => mine.has(s)));
  // Only clashes between segment activities matter; general sessions overlap by design.
  const conflicts = findConflicts(relevant.filter((a) => a.segments.length > 0 && a.category !== "logistics"));
  return { activities: relevant, conflicts };
}

/** Everything the dashboard needs, from real records, in a fixed number of queries. */
export async function dashboard(userId: string) {
  const profile = await getMyProfile(userId);
  const ev = await currentEvent();
  const [registration, segments, schedule] = await Promise.all([
    Registration.findOne({ eventId: ev._id, participantId: profile._id }).sort({ createdAt: -1 }).select("-__v -holdsSeat").lean(),
    mySegments(profile._id),
    mySchedule(profile._id),
  ]);
  const deadlines = segments
    .filter((s) => (s.status === "pending" || s.status === "approved") && s.segment?.submissionClosesAt)
    .map((s) => ({ segment: s.segment!.slug, kind: "submission", at: s.segment!.submissionClosesAt }))
    .sort((a, b) => +a.at! - +b.at!);
  return {
    profile,
    registration,
    segments,
    upcomingDeadlines: deadlines,
    schedule: { conflicts: schedule.conflicts, count: schedule.activities.length },
    event: { name: ev.eventName, date: ev.eventDate, timezone: ev.timezone },
  };
}
