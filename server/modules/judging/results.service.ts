import "server-only";
import { env } from "@/server/config/env";
import { enqueue } from "@/server/integrations/queue/outbox";
import { Types, type ClientSession } from "mongoose";
import { withTransaction } from "@/server/database/transaction";
import { Evaluation } from "@/server/models/evaluation.model";
import { JudgeAssignment } from "@/server/models/judge-assignment.model";
import { Participant } from "@/server/models/participant.model";
import { Result, ResultSet } from "@/server/models/result.model";
import { Segment } from "@/server/models/segment.model";
import { SegmentRegistration } from "@/server/models/segment-registration.model";
import { Submission } from "@/server/models/submission.model";
import { Team } from "@/server/models/team.model";
import { User } from "@/server/models/user.model";
import { audit } from "@/server/modules/audit/audit.service";
import { currentEvent } from "@/server/modules/event/event.service";
import type { Actor } from "@/server/security/authentication";
import { requirePermission } from "@/server/security/authorization";
import { conflict, invalid, notFound } from "@/server/utils/errors";
import { userNames } from "@/server/modules/registration/admin-registration.service";
import { publishedCriteria } from "./judging.service";
import { aggregateTotals, rank, round2, type Aggregation, type TieRule } from "./scoring";
import { notify, usersOfOwners } from "@/server/modules/notification/notification.service";

/** Submissions that compete for results. Sent-back, rejected and draft ones don't. */
const RANKED = ["submitted", "resubmitted", "underReview", "accepted", "evaluated"] as const;

async function segmentOf(idOrSlug: string) {
  const ev = await currentEvent();
  const seg = await Segment.findOne({ eventId: ev._id, ...(/^[a-f\d]{24}$/i.test(idOrSlug) ? { _id: idOrSlug } : { slug: idOrSlug }) }).select("_id slug name eventId").lean();
  if (!seg) throw notFound("Segment");
  return seg;
}

async function loadSet(seg: { _id: Types.ObjectId; eventId: Types.ObjectId }, session?: ClientSession) {
  return (await ResultSet.findOneAndUpdate({ segmentId: seg._id }, { $setOnInsert: { eventId: seg.eventId } }, { upsert: true, returnDocument: "after", session }).lean())!;
}
type SetDoc = Awaited<ReturnType<typeof loadSet>>;

const setDto = (s: SetDoc, slug: string) => ({
  segment: slug, status: s.status, aggregation: s.aggregation, tieRule: s.tieRule, minimumEvaluations: s.minimumEvaluations, feedbackReleased: s.feedbackReleased,
  awards: Object.fromEntries(Object.entries(s.awards ?? {})), adjustments: s.adjustments.map((a) => ({ ...a, submissionId: String(a.submissionId) })),
  calculationVersion: s.calculationVersion, approvedVersion: s.approvedVersion, approvedAt: s.approvedAt, publishedVersion: s.publishedVersion, publishedAt: s.publishedAt,
});

async function ownerNames(subs: { teamId?: Types.ObjectId | null; participantId?: Types.ObjectId | null }[], session?: ClientSession) {
  const [teams, people] = await Promise.all([
    Team.find({ _id: { $in: subs.map((s) => s.teamId).filter(Boolean) } }).select("name").session(session ?? null).lean(),
    Participant.find({ _id: { $in: subs.map((s) => s.participantId).filter(Boolean) } }).select("fullName").session(session ?? null).lean(),
  ]);
  return (s: { teamId?: Types.ObjectId | null; participantId?: Types.ObjectId | null }) =>
    s.teamId ? teams.find((t) => t._id.equals(s.teamId!))?.name ?? "Team" : people.find((p) => p._id.equals(s.participantId!))?.fullName ?? "Participant";
}

/**
 * Live calculation from submitted evaluations of active assignments (removed assignments are waived).
 * A row is complete when it has at least minimumEvaluations judges and every active one has submitted.
 */
async function calculate(seg: { _id: Types.ObjectId }, set: SetDoc, session?: ClientSession) {
  const subs = await Submission.find({ segmentId: seg._id, status: { $in: [...RANKED] } }).session(session ?? null).lean();
  const ids = subs.map((s) => s._id);
  const [asg, evals, rubric, owner] = await Promise.all([
    JudgeAssignment.find({ submissionId: { $in: ids }, status: "active" }).session(session ?? null).lean(),
    Evaluation.find({ submissionId: { $in: ids }, status: "submitted" }).session(session ?? null).lean(),
    publishedCriteria(seg._id, undefined, session),
    ownerNames(subs, session),
  ]);
  const names = new Map((await User.find({ _id: { $in: asg.map((a) => a.judgeId) } }).select("name").session(session ?? null).lean()).map((u) => [String(u._id), u.name]));
  // Tiebreak: mean share of the heaviest criterion in the current rubric.
  const top = rubric ? [...rubric.criteria].sort((a, b) => b.weight - a.weight)[0] : undefined;
  const rows = subs.map((s) => {
    const mine = asg.filter((a) => a.submissionId.equals(s._id));
    const done = evals.filter((e) => mine.some((a) => a._id.equals(e.judgeAssignmentId)));
    const base = aggregateTotals(done.map((e) => ({ weighted: e.totalScore ?? 0, raw: e.rawScore ?? 0 })), set.aggregation as Aggregation);
    const adjustment = round2(set.adjustments.filter((a) => a.submissionId?.equals(s._id)).reduce((n, a) => n + (a.delta ?? 0), 0));
    const tops = top ? done.map((e) => e.scores.find((x) => x.criterionId === top.criterionId)?.awardedPoints).filter((x): x is number => x != null) : [];
    return {
      submissionId: String(s._id), teamId: s.teamId ?? null, participantId: s.participantId ?? null, title: s.title, ownerName: owner(s),
      judgeScores: mine.map((a) => ({ judgeId: String(a.judgeId), judgeName: names.get(String(a.judgeId)) ?? "Judge", total: done.find((e) => e.judgeAssignmentId.equals(a._id))?.totalScore ?? null })),
      judgeCount: done.length, adjustment, score: base == null ? null : round2(base + adjustment),
      tiebreak: tops.length && top ? round2(tops.reduce((n, x) => n + x, 0) / tops.length / top.maximumPoints) : null,
      complete: mine.length >= Math.max(1, set.minimumEvaluations) && done.length === mine.length,
      award: (set.awards as Record<string, string> | undefined)?.[String(s._id)] ?? null,
    };
  });
  return rank(rows, set.tieRule as TieRule).map(({ score, ...r }) => ({ ...r, tiebreak: undefined, aggregate: score }));
}

/* ───────── staff ───────── */

const requireResults = (actor: Actor | null, segmentId: Types.ObjectId, perm: "result.approve" | "result.publish" = "result.approve") => requirePermission(actor, perm, { segmentId: String(segmentId) });

/** The live preview plus the publication state. Draft numbers never leave staff APIs. */
export async function getResultsAdmin(actorOrNull: Actor | null, slug: string) {
  const seg = await segmentOf(slug);
  requireResults(actorOrNull, seg._id);
  const set = await loadSet(seg);
  const names = await userNames(set.adjustments.map((a) => a.by));
  const dto = setDto(set, seg.slug);
  return { set: { ...dto, adjustments: dto.adjustments.map((a) => ({ ...a, by: names.get(String(a.by)) ?? "staff" })) }, rows: await calculate(seg, set) };
}

const audited = (actor: Actor, action: string, segmentId: Types.ObjectId, extra: { previousState?: unknown; newState?: unknown; reason?: string | null; requestId: string }, session: ClientSession) =>
  audit({ actorId: actor.userId, actorRole: actor.primaryRole, action, resourceType: "ResultSet", resourceId: String(segmentId), ...extra }, session);

/** Scoring rules and awards. Changing them sends approved results back to draft; published ones must be unpublished first. */
export async function updateResultSet(
  actorOrNull: Actor | null, slug: string,
  patch: { aggregation?: Aggregation; tieRule?: TieRule; awards?: Record<string, string>; feedbackReleased?: boolean; minimumEvaluations?: number }, requestId: string,
) {
  const seg = await segmentOf(slug);
  const actor = requireResults(actorOrNull, seg._id, patch.feedbackReleased === undefined ? "result.approve" : "result.publish");
  await withTransaction(async (session) => {
    const set = await loadSet(seg, session);
    const scoring = patch.aggregation !== undefined || patch.tieRule !== undefined || patch.awards !== undefined || patch.minimumEvaluations !== undefined;
    if (scoring && set.status === "published") throw conflict("Unpublish the results before changing scoring rules or awards.");
    if (patch.awards) {
      const valid = await Submission.countDocuments({ _id: { $in: Object.keys(patch.awards).filter((k) => Types.ObjectId.isValid(k)) }, segmentId: seg._id });
      if (valid !== Object.keys(patch.awards).length) throw invalid("Awards can only go to this segment's submissions.");
    }
    const $set: Record<string, unknown> = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    if (patch.awards) $set.awards = Object.fromEntries(Object.entries(patch.awards).filter(([, v]) => v.trim()));
    if (scoring && set.status === "approved") $set.status = "draft";
    const r = await ResultSet.updateOne({ _id: set._id, status: set.status }, { $set }, { session });
    if (!r.matchedCount) throw conflict("The results changed. Reload and try again.");
    await audited(actor, "results.update_rules", seg._id, { previousState: { aggregation: set.aggregation, tieRule: set.tieRule, feedbackReleased: set.feedbackReleased }, newState: $set, requestId }, session);
  });
}

/** A manual, reasoned change to one submission's score. Recorded on the set and in the audit log. */
export async function adjustScore(actorOrNull: Actor | null, slug: string, submissionId: string, delta: number, reason: string, requestId: string) {
  const seg = await segmentOf(slug);
  const actor = requireResults(actorOrNull, seg._id);
  if (!Types.ObjectId.isValid(submissionId) || !(await Submission.exists({ _id: submissionId, segmentId: seg._id }))) throw notFound("Submission");
  await withTransaction(async (session) => {
    const set = await loadSet(seg, session);
    if (set.status === "published") throw conflict("Unpublish the results before adjusting scores.");
    const r = await ResultSet.updateOne(
      { _id: set._id, status: set.status },
      { $set: { status: "draft" }, $push: { adjustments: { submissionId, delta: round2(delta), reason, by: actor.userId, at: new Date() } } },
      { session },
    );
    if (!r.matchedCount) throw conflict("The results changed. Reload and try again.");
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: "results.adjust", resourceType: "Submission", resourceId: submissionId, newState: { delta: round2(delta) }, reason, requestId }, session);
  });
}

/**
 * draft → approved: every row must be complete. Writes an immutable snapshot (a new calculationVersion).
 * approved → published: one write moves the published pointer to the approved snapshot.
 * published → approved (unpublish), approved → draft: move the pointer back. Snapshots are kept as history.
 */
export async function setResultStatus(actorOrNull: Actor | null, slug: string, to: "draft" | "approved" | "published", reason: string | null, requestId: string) {
  const seg = await segmentOf(slug);
  const set0 = await loadSet(seg);
  const publishing = to === "published" || set0.status === "published";
  const actor = requireResults(actorOrNull, seg._id, publishing ? "result.publish" : "result.approve");
  if (!reason && to !== "published") throw invalid("Give a reason.", [{ path: "reason", message: "required" }]);
  return withTransaction(async (session) => {
    const set = await loadSet(seg, session);
    const now = new Date();
    const hist = { at: now, by: actor.userId, from: set.status, to, reason };
    let $set: Record<string, unknown>;
    if (set.status === "draft" && to === "approved") {
      const rows = await calculate(seg, set, session);
      if (!rows.length) throw conflict("There are no submissions to rank.");
      const missing = rows.filter((r) => !r.complete);
      if (missing.length) throw conflict(`Evaluations are still missing for ${missing.length} submission${missing.length === 1 ? "" : "s"}. Complete them or remove those judges first.`);
      const version = set.calculationVersion + 1;
      await Result.insertMany(
        rows.map((r) => ({
          segmentId: seg._id, calculationVersion: version, submissionId: r.submissionId, teamId: r.teamId, participantId: r.participantId, title: r.title, ownerName: r.ownerName,
          aggregateScore: r.aggregate, judgeCount: r.judgeCount, rank: r.rank, tied: r.tied, award: r.award, adjustment: r.adjustment,
          scoreBreakdown: r.judgeScores.map((j) => ({ total: j.total })), aggregationMethod: set.aggregation,
        })),
        { session },
      );
      $set = { status: "approved", calculationVersion: version, approvedVersion: version, approvedBy: actor.userId, approvedAt: now };
    } else if (set.status === "approved" && to === "published") {
      $set = { status: "published", publishedVersion: set.approvedVersion, publishedAt: now };
    } else if (set.status === "published" && to === "approved") {
      $set = { status: "approved", publishedVersion: null };
    } else if (set.status === "approved" && to === "draft") {
      $set = { status: "draft", approvedVersion: null };
    } else {
      throw conflict(`Results can't go from ${set.status} to ${to}.`);
    }
    const r = await ResultSet.updateOne({ _id: set._id, status: set.status, calculationVersion: set.calculationVersion }, { $set, $push: { statusHistory: hist } }, { session });
    if (!r.modifiedCount) throw conflict("The results changed. Reload and try again.");
    // Only after the publish write succeeded, inside the same transaction.
    if (to === "published") {
      const rows = await Result.find({ segmentId: seg._id, calculationVersion: set.approvedVersion }).select("participantId teamId").session(session).lean();
      const users = await usersOfOwners(rows, session);
      await notify(users, `results:${seg._id}:${set.approvedVersion}`, { type: "results", priority: "important", title: `${seg.name} results are published`, actionUrl: "/portal/results", resourceType: "ResultSet", resourceId: String(seg._id) }, session);
      const emails = await User.find({ _id: { $in: users } }).select("email name").session(session).lean();
      for (const u of emails) await enqueue("email.send", { to: u.email, template: "resultsPublished", vars: { name: u.name, segment: seg.name, url: `${env().APP_URL}/portal/results` } }, `email:results:${seg._id}:${set.approvedVersion}:${u._id}`, session);
    }
    await audited(actor, `results.${to}`, seg._id, { previousState: { status: set.status, publishedVersion: set.publishedVersion }, newState: $set, reason, requestId }, session);
  });
}

/* ───────── participants & public: published snapshots only ───────── */

/** The caller's submissions with their published result, and judges' feedback once released (judges unnamed). */
export async function myResults(participantId: Types.ObjectId) {
  const regs = await SegmentRegistration.find({ participantId, status: { $in: ["pending", "approved"] } }).select("segmentId teamId").lean();
  if (!regs.length) return [];
  const subs = await Submission.find({ $or: regs.map((r) => (r.teamId ? { segmentId: r.segmentId, teamId: r.teamId } : { segmentId: r.segmentId, participantId })), status: { $ne: "draft" } }).lean();
  const [sets, segs] = await Promise.all([
    ResultSet.find({ segmentId: { $in: subs.map((s) => s.segmentId) }, status: "published" }).lean(),
    Segment.find({ _id: { $in: subs.map((s) => s.segmentId) } }).select("slug").lean(),
  ]);
  const results = await Result.find({ $or: sets.length ? sets.map((s) => ({ segmentId: s.segmentId, calculationVersion: s.publishedVersion })) : [{ _id: null }], submissionId: { $in: subs.map((s) => s._id) } }).lean();
  const released = sets.filter((s) => s.feedbackReleased).map((s) => s.segmentId);
  const feedback = released.length ? await Evaluation.find({ submissionId: { $in: subs.map((s) => s._id) }, segmentId: { $in: released }, status: "submitted" }).lean() : [];
  return subs.map((s) => {
    const set = sets.find((x) => x.segmentId.equals(s.segmentId));
    const r = set && results.find((x) => x.submissionId.equals(s._id));
    return {
      segment: segs.find((x) => x._id.equals(s.segmentId))?.slug ?? "", submissionId: String(s._id), published: !!set,
      result: r ? { aggregateScore: r.aggregateScore, rank: r.rank, tied: r.tied, award: r.award, judgeCount: r.judgeCount, title: r.title, ownerName: r.ownerName } : null,
      feedback: feedback.filter((e) => e.submissionId.equals(s._id)).map((e, i) => ({ judge: `Judge ${i + 1}`, totalScore: e.totalScore, rubricVersion: e.rubricVersion, scores: e.scores, generalFeedback: e.generalFeedback })),
    };
  });
}

/** Published rankings for every segment, or one. No per-judge numbers and no draft data. */
export async function publicResults(slug?: string) {
  const ev = await currentEvent();
  const segs = await Segment.find({ eventId: ev._id, publicationStatus: "published", ...(slug ? { slug } : {}) }).select("slug name").lean();
  const sets = await ResultSet.find({ segmentId: { $in: segs.map((s) => s._id) }, status: "published" }).lean();
  if (!sets.length) return [];
  const rows = await Result.find({ $or: sets.map((s) => ({ segmentId: s.segmentId, calculationVersion: s.publishedVersion })) }).sort({ rank: 1 }).lean();
  return sets.map((s) => ({
    segment: segs.find((x) => x._id.equals(s.segmentId))!.slug, publishedAt: s.publishedAt,
    rows: rows.filter((r) => r.segmentId.equals(s.segmentId)).map((r) => ({ rank: r.rank, tied: r.tied, title: r.title, ownerName: r.ownerName, aggregateScore: r.aggregateScore, award: r.award })),
  }));
}
