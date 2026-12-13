import "server-only";
import { Types } from "mongoose";
import { CheckIn, Checkpoint, Participant, Payment, Registration, Segment, SegmentRegistration, Ticket, AuditLog, User } from "@/server/models";
import { notFound } from "@/server/utils/errors";
import { currentEvent } from "@/server/modules/event/event.service";
import { EVENT_TIMEZONE } from "@/server/config/constants";

const tally = (rows: { _id: unknown; count: number }[]) => rows.map((r) => ({ name: String(r._id ?? ""), count: r.count }));

/** Dashboard numbers from live records. Teams, submissions and evaluations arrive with their phases. */
export async function adminAnalytics() {
  const ev = await currentEvent();
  const live = { eventId: ev._id, registrationStatus: { $ne: "draft" } };
  const main = await Checkpoint.findOne({ eventId: ev._id, slug: "main" }).select("_id").lean();
  const [byStatus, byPayment, growth, people, segs, segCounts, ticketsIssued, checkedIn, byHour] = await Promise.all([
    Registration.aggregate([{ $match: live }, { $group: { _id: "$registrationStatus", count: { $sum: 1 } } }]),
    Registration.aggregate([{ $match: live }, { $group: { _id: "$paymentStatus", count: { $sum: 1 } } }]),
    Registration.aggregate([
      { $match: live },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: { $ifNull: ["$registeredAt", "$createdAt"] }, timezone: EVENT_TIMEZONE } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Registration.aggregate([
      { $match: live },
      { $lookup: { from: "participants", localField: "participantId", foreignField: "_id", as: "p", pipeline: [{ $project: { department: 1, batch: 1 } }] } },
      { $unwind: "$p" },
      { $facet: {
        department: [{ $group: { _id: "$p.department", count: { $sum: 1 } } }, { $sort: { count: -1 } }],
        batch: [{ $match: { "p.batch": { $nin: ["", null] } } }, { $group: { _id: "$p.batch", count: { $sum: 1 } } }, { $sort: { _id: 1 } }],
      } },
    ]),
    Segment.find({ eventId: ev._id }).select("slug shortName name accentColor").lean(),
    SegmentRegistration.aggregate([{ $match: { eventId: ev._id, status: { $in: ["pending", "approved"] } } }, { $group: { _id: "$segmentId", count: { $sum: 1 } } }]),
    Ticket.countDocuments({ eventId: ev._id, status: "active" }),
    main ? CheckIn.distinct("registrationId", { checkpointId: main._id }).then((x) => x.length) : 0,
    main
      ? CheckIn.aggregate([{ $match: { checkpointId: main._id } }, { $group: { _id: { $dateToString: { format: "%H:00", date: "$verifiedAt", timezone: EVENT_TIMEZONE } }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }])
      : [],
  ]);
  const status = Object.fromEntries(byStatus.map((r) => [r._id, r.count])) as Record<string, number>;
  const pay = Object.fromEntries(byPayment.map((r) => [r._id, r.count])) as Record<string, number>;
  const capacity = ev.maximumParticipants ?? ev.planningCapacityReference;
  let cum = 0;
  return {
    totals: {
      registrations: Object.values(status).reduce((a, b) => a + b, 0),
      confirmed: status.confirmed ?? 0,
      pending: status.pending ?? 0,
      paymentsVerified: (pay.verified ?? 0) + (pay.waived ?? 0),
      paymentsPending: pay.pending ?? 0,
      ticketsIssued,
      checkedIn,
      activeTeams: 0,
      submissions: 0,
      pendingEvaluations: 0,
      capacityRemaining: capacity == null ? 0 : Math.max(0, capacity - ev.reservedCount),
    },
    growth: growth.map((g) => ({ date: g._id as string, count: g.count as number, cumulative: (cum += g.count) })),
    byDepartment: tally(people[0]?.department ?? []),
    byBatch: tally(people[0]?.batch ?? []),
    bySegment: segs.map((s) => ({ slug: s.slug, name: s.shortName || s.name, accent: s.accentColor, count: segCounts.find((c) => String(c._id) === String(s._id))?.count ?? 0 })),
    registrationStatus: tally(byStatus),
    paymentStatus: tally(byPayment),
    checkInsByHour: byHour.map((h) => ({ hour: h._id as string, count: h.count as number })),
  };
}

/** Most recent audit entries with actor names. ?limit (max 500). */
export async function recentAuditLogs(limit: number) {
  const rows = await AuditLog.find().sort({ timestamp: -1 }).limit(Math.min(Math.max(limit, 1), 500)).lean();
  const users = await User.find({ _id: { $in: rows.map((r) => r.actorId).filter(Boolean) } }).select("name").lean();
  const names = new Map(users.map((u) => [String(u._id), u.name]));
  const people = await Participant.find({ _id: { $in: rows.filter((r) => r.resourceType === "Participant").map((r) => r.resourceId) } }).select("participantReference").lean();
  const regs = await Registration.find({ _id: { $in: rows.filter((r) => r.resourceType === "Registration").map((r) => r.resourceId) } }).select("registrationReference").lean();
  const tickets = await Ticket.find({ _id: { $in: rows.filter((r) => r.resourceType === "Ticket").map((r) => r.resourceId) } }).select("ticketReference").lean();
  const payments = await Payment.find({ _id: { $in: rows.filter((r) => r.resourceType === "Payment").map((r) => r.resourceId) } }).select("paymentReference").lean();
  const segs = await Segment.find({ _id: { $in: rows.filter((r) => r.resourceType === "Segment").map((r) => r.resourceId) } }).select("slug").lean();
  const refs = new Map([
    ...people.map((p) => [String(p._id), p.participantReference]), ...regs.map((r) => [String(r._id), r.registrationReference]), ...tickets.map((t) => [String(t._id), t.ticketReference]),
    ...payments.map((p) => [String(p._id), p.paymentReference]), ...segs.map((x) => [String(x._id), x.slug]),
  ] as [string, string][]);
  return rows.map((r) => ({
    id: String(r._id), at: r.timestamp, actorId: r.actorId ? String(r.actorId) : null, actorName: r.actorId ? names.get(String(r.actorId)) ?? "staff" : "System", actorRole: r.actorRole,
    action: r.action, resourceType: r.resourceType, resourceId: r.resourceId ? String(r.resourceId) : null, resourceRef: r.resourceId ? refs.get(String(r.resourceId)) ?? null : null, reason: r.reason,
  }));
}

/** One audit record in full, including the (already redacted) before and after states. Read-only. */
export async function auditLogDetail(id: string) {
  if (!Types.ObjectId.isValid(id)) throw notFound("Audit record");
  const r = await AuditLog.findById(id).lean();
  if (!r) throw notFound("Audit record");
  const actor = r.actorId ? await User.findById(r.actorId).select("name").lean() : null;
  return { ...r, id: String(r._id), actorName: actor?.name ?? (r.actorId ? "staff" : "System") };
}
