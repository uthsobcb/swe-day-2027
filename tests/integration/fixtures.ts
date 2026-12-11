import type { Types } from "mongoose";
import { CURRENT_EVENT_SLUG } from "@/server/config/constants";
import { EventSettings, Participant, Segment, User } from "@/server/models";
import { registerAccount } from "@/server/modules/auth/auth.service";

export async function seedEvent(over: Record<string, unknown> = {}) {
  return EventSettings.create({
    eventName: "SWE-DAY 2027", eventSlug: CURRENT_EVENT_SLUG, eventYear: 2027, organizer: "Dept of SWE",
    registrationEnabled: true, manualApprovalRequired: true, emailVerificationRequired: true, ...over,
  });
}

export async function seedSegment(eventId: Types.ObjectId, slug: string, over: Record<string, unknown> = {}) {
  return Segment.create({ eventId, slug, name: slug.toUpperCase(), category: "tech", publicationStatus: "published", lifecycleStatus: "registrationOpen", ...over });
}

let n = 0;
/** A participant account (optionally email-verified) with its registration submitted for `segments`. */
export async function signUp(segments: string[] | undefined, opts: { verified?: boolean; category?: "student" | "faculty" } = {}) {
  n++;
  const email = `p${n}-${Date.now()}@example.com`;
  const r = await registerAccount(
    { name: `P ${n}`, email, password: "password-1", participant: { fullName: `Participant ${n}`, studentId: `ID-${n}-${Date.now()}`, university: "DIU", participantCategory: opts.category ?? "student" }, segments },
    "req_test",
  );
  if (opts.verified) await User.updateOne({ _id: r.userId }, { $set: { emailVerifiedAt: new Date(), accountStatus: "active" } });
  const participant = await Participant.findOne({ userId: r.userId }).lean();
  return { ...r, email, participant: participant! };
}
