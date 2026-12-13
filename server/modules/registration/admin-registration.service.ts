import "server-only";
import { Types, type PipelineStage } from "mongoose";
import { z } from "zod";
import { withTransaction } from "@/server/database/transaction";
import { AuditLog } from "@/server/models/audit-log.model";
import { Participant } from "@/server/models/participant.model";
import { Registration, REGISTRATION_PAYMENT_STATUSES, REGISTRATION_STATUSES, VERIFICATION_STATUSES } from "@/server/models/registration.model";
import { Segment } from "@/server/models/segment.model";
import { SegmentRegistration } from "@/server/models/segment-registration.model";
import { User } from "@/server/models/user.model";
import { currentEvent } from "@/server/modules/event/event.service";
import { AppError, notFound, toAppError } from "@/server/utils/errors";
import { escapeRegex, pagination } from "@/server/utils/pagination";
import { cancelRegistration, confirmationBlockers, confirmRegistration, rejectRegistration, requestCorrection, type ActorRef } from "./registration.service";

export const listFilters = z.object({
  status: z.enum(REGISTRATION_STATUSES).optional(),
  paymentStatus: z.enum(REGISTRATION_PAYMENT_STATUSES).optional(),
  verificationStatus: z.enum(VERIFICATION_STATUSES).optional(),
  segment: z.string().regex(/^[a-z0-9-]{2,60}$/).optional(),
  department: z.string().max(120).optional(),
  batch: z.string().max(20).optional(),
  category: z.string().max(40).optional(),
  q: z.string().trim().max(100).optional(),
});

const SORTABLE = ["registeredAt", "createdAt", "registrationReference", "registrationStatus"] as const;

/** One aggregation: filter → join participant → search → count + page → join email and segments for the page only. */
export async function listRegistrations(params: URLSearchParams) {
  const f = listFilters.parse(Object.fromEntries(params));
  const page = pagination(params, SORTABLE, "-createdAt");
  const ev = await currentEvent();

  const match: Record<string, unknown> = { eventId: ev._id };
  if (f.status) match.registrationStatus = f.status;
  if (f.paymentStatus) match.paymentStatus = f.paymentStatus;
  if (f.verificationStatus) match.verificationStatus = f.verificationStatus;
  if (f.category) match.participantCategory = f.category;
  if (f.segment) {
    const seg = await Segment.findOne({ eventId: ev._id, slug: f.segment }).select("_id").lean();
    const ids = seg ? await SegmentRegistration.distinct("registrationId", { segmentId: seg._id, status: { $in: ["pending", "approved"] } }) : [];
    match._id = { $in: ids };
  }

  const pMatch: Record<string, unknown> = {};
  if (f.department) pMatch["p.department"] = new RegExp(`^${escapeRegex(f.department)}$`, "i");
  if (f.batch) pMatch["p.batch"] = f.batch;
  if (f.q) {
    const rx = new RegExp(escapeRegex(f.q), "i");
    pMatch.$or = [{ "p.fullName": rx }, { "p.studentId": rx }, { "p.participantReference": rx }, { registrationReference: rx }];
  }

  const pipeline: PipelineStage[] = [
    { $match: match },
    { $lookup: { from: Participant.collection.name, localField: "participantId", foreignField: "_id", as: "p" } },
    { $unwind: "$p" },
    ...(Object.keys(pMatch).length ? [{ $match: pMatch }] : []),
    {
      $facet: {
        total: [{ $count: "n" }],
        rows: [
          { $sort: page.sort },
          { $skip: page.skip },
          { $limit: page.pageSize },
          { $lookup: { from: User.collection.name, localField: "p.userId", foreignField: "_id", as: "u", pipeline: [{ $project: { email: 1, emailVerifiedAt: 1, accountStatus: 1 } }] } },
          {
            $lookup: {
              from: SegmentRegistration.collection.name,
              localField: "_id",
              foreignField: "registrationId",
              as: "srs",
              pipeline: [
                { $match: { status: { $in: ["pending", "approved"] } } },
                { $lookup: { from: Segment.collection.name, localField: "segmentId", foreignField: "_id", as: "s", pipeline: [{ $project: { slug: 1 } }] } },
                { $project: { slug: { $first: "$s.slug" }, status: 1 } },
              ],
            },
          },
          {
            $project: {
              registrationReference: 1, registrationStatus: 1, paymentStatus: 1, verificationStatus: 1, participantCategory: 1, feeSnapshot: 1, currency: 1, registeredAt: 1, confirmedAt: 1, createdAt: 1,
              participant: { id: "$p._id", reference: "$p.participantReference", fullName: "$p.fullName", studentId: "$p.studentId", department: "$p.department", batch: "$p.batch", university: "$p.university" },
              account: { email: { $first: "$u.email" }, emailVerified: { $ne: [{ $first: "$u.emailVerifiedAt" }, null] }, status: { $first: "$u.accountStatus" } },
              segments: "$srs",
            },
          },
        ],
      },
    },
  ];
  const [out] = await Registration.aggregate(pipeline);
  return { rows: out.rows, meta: page.meta(out.total[0]?.n ?? 0) };
}

export async function getRegistrationDetail(id: string) {
  if (!Types.ObjectId.isValid(id)) throw notFound("Registration");
  const reg = await Registration.findById(id).select("-__v").lean();
  if (!reg) throw notFound("Registration");
  const participant = await Participant.findById(reg.participantId).select("-__v +staffNotes").lean();
  const [user, segments, history, ev] = await Promise.all([
    User.findById(participant?.userId).select("name email emailVerifiedAt accountStatus lastLoginAt createdAt").lean(),
    SegmentRegistration.find({ registrationId: reg._id }).lean(),
    // The registration's own trail plus account, participant and payment actions on this person.
    AuditLog.find({ $or: [{ resourceType: "Registration", resourceId: id }, { resourceId: { $in: [String(reg.participantId), String(participant?.userId)] } }] }).sort({ timestamp: -1 }).limit(50).lean(),
    currentEvent(),
  ]);
  const segs = await Segment.find({ _id: { $in: segments.map((s) => s.segmentId) } }).select("slug name").lean();
  const bySeg = new Map(segs.map((s) => [String(s._id), s]));
  const { staffNotes = [], ...person } = participant ?? ({} as NonNullable<typeof participant>);
  const names = await userNames([...reg.statusHistory.map((h) => h.by), ...history.map((h) => h.actorId), ...staffNotes.map((n) => n.by)]);
  return {
    registration: { ...reg, statusHistory: reg.statusHistory.map((h) => ({ ...h, by: h.by ? names.get(String(h.by)) ?? "staff" : "System" })) },
    participant: participant && person,
    notes: staffNotes.map((n) => ({ at: n.at, by: names.get(String(n.by)) ?? "staff", text: n.text })).reverse(),
    account: user,
    segments: segments.map((s) => ({ ...s, segment: bySeg.get(String(s.segmentId)) })),
    confirmationBlockers: reg.registrationStatus === "pending" ? await confirmationBlockers(reg._id, ev) : [],
    history: history.map((h) => ({ ...h, actorName: h.actorId ? names.get(String(h.actorId)) ?? "staff" : "System" })),
  };
}

/** id → display name for the user ids that appear in histories. */
export async function userNames(ids: unknown[]) {
  const valid = [...new Set(ids.filter(Boolean).map(String))].filter((x) => Types.ObjectId.isValid(x));
  const users = await User.find({ _id: { $in: valid } }).select("name").lean();
  return new Map(users.map((u) => [String(u._id), u.name]));
}

export const ACTIONS = ["approve", "reject", "requestCorrection", "cancel"] as const;
export type Action = (typeof ACTIONS)[number];

export async function applyAction(id: string, action: Action, reason: string | undefined, actor: ActorRef) {
  if (!Types.ObjectId.isValid(id)) throw notFound("Registration");
  if (action !== "approve" && !reason) throw new AppError("VALIDATION_ERROR", "A reason is required.", [{ path: "reason", message: "required" }]);
  return withTransaction((s) => {
    switch (action) {
      case "approve": return confirmRegistration(id, actor, s);
      case "reject": return rejectRegistration(id, reason!, actor, s);
      case "requestCorrection": return requestCorrection(id, reason!, actor, s);
      case "cancel": return cancelRegistration(id, reason!, actor, s);
    }
  });
}

/** Each record is validated and committed on its own; the response reports every outcome. */
export async function bulkAction(ids: string[], action: Action, reason: string | undefined, actor: ActorRef) {
  const results: { id: string; ok: boolean; status?: string; error?: { code: string; message: string } }[] = [];
  for (const id of [...new Set(ids)]) {
    try {
      const doc = await applyAction(id, action, reason, actor);
      results.push({ id, ok: true, status: doc.registrationStatus });
    } catch (e) {
      const err = toAppError(e);
      results.push({ id, ok: false, error: { code: err.code, message: err.message } });
    }
  }
  return { succeeded: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results };
}

/** Staff view of a participant: their latest registration detail, or just the profile if none exists. */
export async function getParticipantDetailAdmin(participantId: string) {
  if (!Types.ObjectId.isValid(participantId)) throw notFound("Participant");
  const latest = await Registration.findOne({ participantId }).sort({ createdAt: -1 }).select("_id").lean();
  if (latest) return getRegistrationDetail(String(latest._id));
  const participant = await Participant.findById(participantId).select("-__v +staffNotes").lean();
  if (!participant) throw notFound("Participant");
  const { staffNotes, ...person } = participant;
  const [account, history] = await Promise.all([
    User.findById(participant.userId).select("name email emailVerifiedAt accountStatus lastLoginAt createdAt").lean(),
    AuditLog.find({ resourceId: { $in: [participantId, String(participant.userId)] } }).sort({ timestamp: -1 }).limit(50).lean(),
  ]);
  const names = await userNames([...history.map((h) => h.actorId), ...staffNotes.map((n) => n.by)]);
  return {
    registration: null, participant: person, account, segments: [], confirmationBlockers: [],
    notes: staffNotes.map((n) => ({ at: n.at, by: names.get(String(n.by)) ?? "staff", text: n.text })).reverse(),
    history: history.map((h) => ({ ...h, actorName: h.actorId ? names.get(String(h.actorId)) ?? "staff" : "System" })),
  };
}
