import "server-only";
import { Types, type ClientSession } from "mongoose";
import { withTransaction } from "@/server/database/transaction";
import { Evaluation } from "@/server/models/evaluation.model";
import { JudgeAssignment } from "@/server/models/judge-assignment.model";
import { Participant } from "@/server/models/participant.model";
import { RoleAssignment } from "@/server/models/role-assignment.model";
import { Rubric } from "@/server/models/rubric.model";
import { Segment } from "@/server/models/segment.model";
import { Submission } from "@/server/models/submission.model";
import { Team } from "@/server/models/team.model";
import { User } from "@/server/models/user.model";
import { audit } from "@/server/modules/audit/audit.service";
import { currentEvent } from "@/server/modules/event/event.service";
import type { Actor } from "@/server/security/authentication";
import { can, requireActiveAccount, requirePermission, scopeOf } from "@/server/security/authorization";
import { conflict, forbidden, invalid, notFound } from "@/server/utils/errors";
import { evaluationTotals, rubricProblems, scoreProblems, type Criterion, type Score } from "./scoring";
import { notify } from "@/server/modules/notification/notification.service";

type Id = Types.ObjectId | string;
const ref = (actor: Actor) => ({ actorId: actor.userId, actorRole: actor.primaryRole });
const LIVE = ["draft", "submitted", "reopened"] as const;
/** Submissions a judge may be assigned to: submitted and not sent back or rejected. */
const JUDGEABLE = ["submitted", "resubmitted", "underReview", "accepted", "evaluated"] as const;

/** Holds the permission for at least one segment; each record is then checked against its own segment. */
function requireSomewhere(actorOrNull: Actor | null, permission: "judge.assign" | "evaluation.submit") {
  const actor = requireActiveAccount(actorOrNull);
  if (!actor.grants.some((g) => g.permission === permission)) throw forbidden();
  return actor;
}

async function segmentBySlugOrId(idOrSlug: string, session?: ClientSession) {
  const ev = await currentEvent(session);
  const byId = /^[a-f\d]{24}$/i.test(idOrSlug);
  const seg = await Segment.findOne({ eventId: ev._id, ...(byId ? { _id: idOrSlug } : { slug: idOrSlug }) }).session(session ?? null).lean();
  if (!seg) throw notFound("Segment");
  return seg;
}

/* ───────── rubrics ───────── */

type RubricDoc = NonNullable<Awaited<ReturnType<typeof loadRubric>>>;
const loadRubric = (segmentId: Id, session?: ClientSession) => Rubric.findOne({ segmentId }).session(session ?? null).lean();
const rubricDto = (r: RubricDoc | null, slug: string) =>
  r && {
    id: String(r._id), segment: slug, version: r.version, status: r.status, criteria: r.criteria as Criterion[], updatedAt: r.updatedAt,
    publishedVersions: r.publishedVersions.map((p) => ({ version: p.version, publishedAt: p.publishedAt, criteria: p.criteria as Criterion[] })),
  };

/** The newest published snapshot, or a specific version of it. */
export async function publishedCriteria(segmentId: Id, version?: number, session?: ClientSession) {
  const r = await loadRubric(segmentId, session);
  const v = version == null ? r?.publishedVersions.at(-1) : r?.publishedVersions.find((p) => p.version === version);
  return v ? { version: v.version!, criteria: v.criteria as Criterion[] } : null;
}

/** Staff who configure the segment, or who approve results, may read its rubric. */
export async function getRubricAdmin(actor: Actor | null, slug: string) {
  const seg = await segmentBySlugOrId(slug);
  if (!can(actor, "segment.update", { segmentId: String(seg._id) }) && !can(actor, "result.approve", { segmentId: String(seg._id) })) requirePermission(actor, "segment.update", { segmentId: String(seg._id) });
  return rubricDto(await loadRubric(seg._id), seg.slug);
}

/** Editing a published rubric starts the next version; published snapshots never change. */
export async function saveRubricDraft(actorOrNull: Actor | null, slug: string, criteria: Criterion[], requestId: string) {
  const seg = await segmentBySlugOrId(slug);
  const actor = requirePermission(actorOrNull, "segment.update", { segmentId: String(seg._id) });
  return withTransaction(async (session) => {
    const cur = await loadRubric(seg._id, session);
    if (!cur) {
      const [r] = await Rubric.create([{ eventId: seg.eventId, segmentId: seg._id, criteria, updatedBy: actor.userId }], { session });
      await Segment.updateOne({ _id: seg._id }, { $set: { rubricId: r._id } }, { session });
    } else {
      const r = await Rubric.updateOne(
        { _id: cur._id, version: cur.version, status: cur.status },
        { $set: { criteria, updatedBy: actor.userId, status: "draft", version: cur.status === "published" ? cur.version + 1 : cur.version } },
        { session },
      );
      if (!r.modifiedCount) throw conflict("Someone else changed this rubric. Reload and try again.");
    }
    await audit({ ...ref(actor), action: "rubric.save_draft", resourceType: "Rubric", resourceId: String(seg._id), newState: { segment: seg.slug, criteria: criteria.length }, requestId }, session);
    return rubricDto(await loadRubric(seg._id, session), seg.slug);
  });
}

export async function publishRubric(actorOrNull: Actor | null, slug: string, requestId: string) {
  const seg = await segmentBySlugOrId(slug);
  const actor = requirePermission(actorOrNull, "segment.update", { segmentId: String(seg._id) });
  return withTransaction(async (session) => {
    const r = await loadRubric(seg._id, session);
    if (!r) throw notFound("Rubric");
    if (r.status === "published") throw conflict("This version is already published. Edit the rubric to start a new version.");
    const problems = rubricProblems(r.criteria as Criterion[]);
    if (problems.length) throw invalid(problems[0].message, problems);
    const u = await Rubric.updateOne(
      { _id: r._id, version: r.version, status: "draft" },
      { $set: { status: "published" }, $push: { publishedVersions: { version: r.version, publishedAt: new Date(), publishedBy: actor.userId, criteria: r.criteria } } },
      { session },
    );
    if (!u.modifiedCount) throw conflict("Someone else changed this rubric. Reload and try again.");
    await audit({ ...ref(actor), action: "rubric.publish", resourceType: "Rubric", resourceId: String(r._id), newState: { segment: seg.slug, version: r.version }, requestId }, session);
    return rubricDto(await loadRubric(seg._id, session), seg.slug);
  });
}

/** A judge sees the published rubric of a segment only while they have an assignment there. */
export async function getRubricForJudge(actorOrNull: Actor | null, slug: string) {
  const seg = await segmentBySlugOrId(slug);
  const actor = requirePermission(actorOrNull, "evaluation.submit", { segmentId: String(seg._id) });
  if (!(await JudgeAssignment.exists({ judgeId: actor.userId, segmentId: seg._id, status: "active" }))) throw notFound("Rubric");
  const p = await publishedCriteria(seg._id);
  return p && { segment: seg.slug, version: p.version, status: "published" as const, criteria: p.criteria };
}

/* ───────── judges & assignments ───────── */

/** Judges (active judge roles) in the segments the caller assigns for, with their progress. */
export async function listJudges(actorOrNull: Actor | null) {
  const actor = requireSomewhere(actorOrNull, "judge.assign");
  return judgesIn(actor);
}
async function judgesIn(actor: Actor) {
  const scope = scopeOf(actor, "judge.assign", "segmentIds");
  const roles = await RoleAssignment.find({ role: "judge", revokedAt: null, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }], ...(scope === "all" ? {} : { segmentIds: { $in: scope } }) }).lean();
  const ids = [...new Set(roles.map((r) => String(r.userId)))];
  const [users, segs, asg, done] = await Promise.all([
    User.find({ _id: { $in: ids } }).select("name").lean(),
    Segment.find({ _id: { $in: roles.flatMap((r) => r.segmentIds) } }).select("slug").lean(),
    JudgeAssignment.aggregate<{ _id: Types.ObjectId; n: number }>([{ $match: { judgeId: { $in: ids.map((i) => new Types.ObjectId(i)) }, status: "active" } }, { $group: { _id: "$judgeId", n: { $sum: 1 } } }]),
    Evaluation.aggregate<{ _id: Types.ObjectId; n: number }>([{ $match: { judgeId: { $in: ids.map((i) => new Types.ObjectId(i)) }, status: "submitted" } }, { $group: { _id: "$judgeId", n: { $sum: 1 } } }]),
  ]);
  const slug = new Map(segs.map((s) => [String(s._id), s.slug]));
  return users.map((u) => ({
    userId: String(u._id), name: u.name,
    segments: [...new Set(roles.filter((r) => r.userId.equals(u._id)).flatMap((r) => r.segmentIds.map((s) => slug.get(String(s)) ?? "")))].filter(Boolean),
    assigned: asg.find((a) => a._id.equals(u._id))?.n ?? 0, completed: done.find((a) => a._id.equals(u._id))?.n ?? 0,
  }));
}

/** A judge must not score their own (or their team's) work. */
async function conflictOfInterest(judgeId: Types.ObjectId, sub: { participantId?: Types.ObjectId | null; teamId?: Types.ObjectId | null }, session: ClientSession) {
  const p = await Participant.findOne({ userId: judgeId }).select("_id").session(session).lean();
  if (!p) return false;
  if (sub.participantId?.equals(p._id)) return true;
  return !!sub.teamId && !!(await Team.exists({ _id: sub.teamId, "members.participantId": p._id }).session(session));
}

/**
 * Assigns every judge to every submission, all or nothing. Existing active pairs are kept, not duplicated.
 * Each judge needs an active judge role for the submission's segment.
 */
export async function assignJudges(actorOrNull: Actor | null, input: { submissionIds: string[]; judgeIds: string[]; deadline: string | null }, requestId: string) {
  const actor = requireSomewhere(actorOrNull, "judge.assign");
  return withTransaction(async (session) => {
    const subs = await Submission.find({ _id: { $in: input.submissionIds.filter((i) => Types.ObjectId.isValid(i)) } }).session(session).lean();
    if (subs.length !== new Set(input.submissionIds).size) throw notFound("Submission");
    const judges = await User.find({ _id: { $in: input.judgeIds.filter((i) => Types.ObjectId.isValid(i)) } }).select("name").session(session).lean();
    if (judges.length !== new Set(input.judgeIds).size) throw notFound("Judge");
    let created = 0;
    for (const sub of subs) {
      if (!can(actor, "judge.assign", { segmentId: String(sub.segmentId) })) throw notFound("Submission");
      if (!(JUDGEABLE as readonly string[]).includes(sub.status)) throw conflict(`${sub.submissionReference} is ${sub.status}, so it can't be judged.`);
      const version = sub.versions.findLastIndex((v) => v.kind === "submitted") + 1;
      for (const j of judges) {
        const role = await RoleAssignment.exists({ userId: j._id, role: "judge", revokedAt: null, segmentIds: sub.segmentId, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }).session(session);
        if (!role) throw invalid(`${j.name} isn't a judge for this segment. Give them the judge role for it on the staff page.`);
        if (await conflictOfInterest(j._id, sub, session)) throw conflict(`${j.name} is part of ${sub.submissionReference}, so they can't judge it.`);
        const r = await JudgeAssignment.updateOne(
          { submissionId: sub._id, judgeId: j._id, status: "active" },
          { $setOnInsert: { segmentId: sub.segmentId, submissionVersion: version, assignedBy: actor.userId, evaluationDeadline: input.deadline ? new Date(input.deadline) : null } },
          { upsert: true, session },
        );
        created += r.upsertedCount;
      }
      // Under review while any judge is pending.
      await Submission.updateOne({ _id: sub._id, status: { $in: ["submitted", "resubmitted", "evaluated"] } }, { $set: { status: "underReview" }, $push: { statusHistory: { at: new Date(), by: actor.userId, from: sub.status, to: "underReview", reason: "Judges assigned" } } }, { session });
      await audit({ ...ref(actor), action: "judges.assign", resourceType: "Submission", resourceId: String(sub._id), newState: { judgeIds: judges.map((j) => String(j._id)) }, requestId }, session);
    }
    return { created };
  });
}

/** Removing an assignment waives that judge for results; their evaluation, if any, is voided. */
export async function removeAssignment(actorOrNull: Actor | null, assignmentId: string, reason: string, requestId: string) {
  if (!Types.ObjectId.isValid(assignmentId)) throw notFound("Assignment");
  const a = await JudgeAssignment.findOne({ _id: assignmentId, status: "active" }).lean();
  if (!a || !can(actorOrNull, "judge.assign", { segmentId: String(a.segmentId) })) throw notFound("Assignment");
  const actor = actorOrNull!;
  await withTransaction(async (session) => {
    const r = await JudgeAssignment.updateOne({ _id: a._id, status: "active" }, { $set: { status: "removed", removedReason: reason } }, { session });
    if (!r.modifiedCount) throw notFound("Assignment");
    await Evaluation.updateMany({ judgeAssignmentId: a._id, status: { $in: [...LIVE] } }, { $set: { status: "voided" } }, { session });
    await syncSubmissionStatus(a.submissionId, actor.userId, session);
    await audit({ ...ref(actor), action: "judges.unassign", resourceType: "Submission", resourceId: String(a.submissionId), previousState: { judgeId: String(a.judgeId) }, reason, requestId }, session);
  });
}

/** evaluated ⇔ at least one active assignment and every one of them has a submitted evaluation. */
async function syncSubmissionStatus(submissionId: Types.ObjectId, by: string, session: ClientSession) {
  const active = await JudgeAssignment.find({ submissionId, status: "active" }).select("_id").session(session).lean();
  const done = active.length ? await Evaluation.countDocuments({ judgeAssignmentId: { $in: active.map((a) => a._id) }, status: "submitted" }).session(session) : 0;
  const complete = active.length > 0 && done === active.length;
  const [from, to] = complete ? (["underReview", "evaluated"] as const) : (["evaluated", "underReview"] as const);
  await Submission.updateOne({ _id: submissionId, status: from }, { $set: { status: to }, $push: { statusHistory: { at: new Date(), by, from, to } } }, { session });
}

/* ───────── evaluations ───────── */

export function evaluationDto(e: { _id: Types.ObjectId; judgeId: Types.ObjectId; submissionId: Types.ObjectId; rubricVersion: number; scores: Score[]; generalFeedback: string; totalScore?: number | null; rawScore?: number | null; status: string; revision: number; submittedAt?: Date | null; updatedAt: Date; revisions?: unknown[] }, opts: { staff?: boolean } = {}) {
  return {
    id: String(e._id), judgeId: String(e.judgeId), submissionId: String(e.submissionId), rubricVersion: e.rubricVersion,
    scores: e.scores.map((s) => ({ criterionId: s.criterionId, awardedPoints: s.awardedPoints, feedback: s.feedback })), generalFeedback: e.generalFeedback,
    totalScore: e.totalScore ?? null, rawScore: e.rawScore ?? null, status: e.status, revision: e.revision, submittedAt: e.submittedAt ?? null, updatedAt: e.updatedAt,
    ...(opts.staff ? { revisions: e.revisions ?? [] } : {}),
  };
}

async function myAssignment(actorOrNull: Actor | null, submissionId: string, session?: ClientSession) {
  if (!Types.ObjectId.isValid(submissionId)) throw notFound("Assignment");
  const actor = requireSomewhere(actorOrNull, "evaluation.submit");
  const a = await JudgeAssignment.findOne({ submissionId, judgeId: actor.userId, status: "active" }).session(session ?? null).lean();
  // The role must still cover the segment: a revoked judge loses access at once.
  if (!a || !can(actor, "evaluation.submit", { segmentId: String(a.segmentId) })) throw notFound("Assignment");
  return { actor, a };
}

/**
 * The judge's queue: the submitted copy each assignment points at, with no participant or team
 * identity (judging is anonymous), and the judge's own evaluation. Never other judges' work.
 */
export async function judgeAssignments(actorOrNull: Actor | null) {
  const actor = requireSomewhere(actorOrNull, "evaluation.submit");
  const asg = await JudgeAssignment.find({ judgeId: actor.userId, status: "active" }).sort({ createdAt: 1 }).lean();
  const allowed = asg.filter((a) => can(actor, "evaluation.submit", { segmentId: String(a.segmentId) }));
  const [subs, segs, evals] = await Promise.all([
    Submission.find({ _id: { $in: allowed.map((a) => a.submissionId) } }).lean(),
    Segment.find({ _id: { $in: allowed.map((a) => a.segmentId) } }).select("slug submissionClosesAt").lean(),
    Evaluation.find({ judgeAssignmentId: { $in: allowed.map((a) => a._id) }, status: { $in: [...LIVE] } }).lean(),
  ]);
  return allowed.flatMap((a) => {
    const s = subs.find((x) => x._id.equals(a.submissionId));
    if (!s) return [];
    const v = s.versions[a.submissionVersion - 1];
    const e = evals.find((x) => x.judgeAssignmentId.equals(a._id));
    return [{
      assignmentId: String(a._id), deadline: a.evaluationDeadline,
      segment: segs.find((x) => x._id.equals(a.segmentId))?.slug ?? "",
      submission: { id: String(s._id), submissionReference: s.submissionReference, title: s.title, ownerType: s.ownerType, formVersion: v?.formVersion ?? s.formVersion, answers: (v?.answers ?? {}) as Record<string, unknown>, status: s.status, submittedAt: v?.savedAt ?? s.submittedAt, createdAt: s.createdAt, updatedAt: s.updatedAt },
      evaluation: e ? evaluationDto(e) : null,
    }];
  });
}

/** Saves the judge's evaluation; with submit, validates it fully and locks it. Totals are always computed here. */
export async function saveEvaluation(actorOrNull: Actor | null, submissionId: string, input: { scores: Score[]; generalFeedback: string }, opts: { submit: boolean }, requestId: string) {
  return withTransaction(async (session) => {
    const { actor, a } = await myAssignment(actorOrNull, submissionId, session);
    if (a.evaluationDeadline && a.evaluationDeadline <= new Date()) throw conflict("The evaluation deadline has passed.");
    const rubric = await publishedCriteria(a.segmentId, undefined, session);
    if (!rubric) throw conflict("This segment's rubric isn't published yet.");
    const cur = await Evaluation.findOne({ judgeAssignmentId: a._id, status: { $in: [...LIVE] } }).session(session).lean();
    if (cur?.status === "submitted") throw conflict("This evaluation is submitted and locked. Ask an organizer to reopen it.");
    const problems = scoreProblems(rubric.criteria, input.scores, { complete: opts.submit });
    if (problems.length) throw invalid(problems[0].message, problems);
    const totals = evaluationTotals(rubric.criteria, input.scores);
    const now = new Date();
    const fields = {
      scores: input.scores, generalFeedback: input.generalFeedback, rubricVersion: rubric.version, totalScore: totals.weighted, rawScore: totals.raw,
      ...(opts.submit ? { status: "submitted" as const, submittedAt: now } : {}),
    };
    let id: Types.ObjectId;
    if (!cur) {
      const [e] = await Evaluation.create([{ judgeAssignmentId: a._id, judgeId: a.judgeId, segmentId: a.segmentId, submissionId: a.submissionId, submissionVersion: a.submissionVersion, ...fields }], { session });
      id = e._id;
    } else {
      const r = await Evaluation.updateOne({ _id: cur._id, status: cur.status, updatedAt: cur.updatedAt }, { $set: fields }, { session });
      if (!r.modifiedCount) throw conflict("This evaluation changed. Reload and try again.");
      id = cur._id;
    }
    if (opts.submit) {
      await syncSubmissionStatus(a.submissionId, actor.userId, session);
      await audit({ ...ref(actor), action: "evaluation.submit", resourceType: "Evaluation", resourceId: String(id), newState: { submissionId, totalScore: totals.weighted, rawScore: totals.raw, rubricVersion: rubric.version }, requestId }, session);
    }
    return evaluationDto((await Evaluation.findById(id).session(session).lean())!);
  });
}

/* ───────── staff: evaluations ───────── */

/** Evaluations of one submission, for staff who assign judges or approve results there. */
export async function listEvaluationsAdmin(actorOrNull: Actor | null, submissionId: string) {
  if (!Types.ObjectId.isValid(submissionId)) throw notFound("Submission");
  const sub = await Submission.findById(submissionId).select("segmentId").lean();
  const segmentId = sub && String(sub.segmentId);
  if (!sub || !(can(actorOrNull, "judge.assign", { segmentId: segmentId! }) || can(actorOrNull, "result.approve", { segmentId: segmentId! }))) throw notFound("Submission");
  const evals = await Evaluation.find({ submissionId, status: { $in: [...LIVE] } }).lean();
  return evals.map((e) => evaluationDto(e, { staff: true }));
}

async function staffEvaluation(actorOrNull: Actor | null, id: string) {
  if (!Types.ObjectId.isValid(id)) throw notFound("Evaluation");
  const e = await Evaluation.findById(id).lean();
  if (!e || !can(actorOrNull, "judge.assign", { segmentId: String(e.segmentId) })) throw notFound("Evaluation");
  return { actor: actorOrNull!, e };
}

/** Unlocks a submitted evaluation for correction. The submitted revision is kept. */
export async function reopenEvaluation(actorOrNull: Actor | null, id: string, reason: string, requestId: string) {
  const { actor, e } = await staffEvaluation(actorOrNull, id);
  if (e.status !== "submitted") throw conflict("Only a submitted evaluation can be reopened.");
  await withTransaction(async (session) => {
    const now = new Date();
    const r = await Evaluation.updateOne(
      { _id: e._id, status: "submitted", revision: e.revision },
      {
        $set: { status: "reopened", revision: e.revision + 1, submittedAt: null },
        $push: { revisions: { revision: e.revision, submittedAt: e.submittedAt, scores: e.scores, generalFeedback: e.generalFeedback, totalScore: e.totalScore, rawScore: e.rawScore, reopenedAt: now, reopenedBy: actor.userId, reason } },
      },
      { session },
    );
    if (!r.modifiedCount) throw conflict("This evaluation changed. Reload and try again.");
    await syncSubmissionStatus(e.submissionId, actor.userId, session);
    await notify([e.judgeId], `evaluation-reopened:${e._id}:${e.revision}`, { type: "evaluation", priority: "important", title: "An evaluation was reopened for correction", message: reason, actionUrl: "/judge", resourceType: "Evaluation", resourceId: id }, session);
    await audit({ ...ref(actor), action: "evaluation.reopen", resourceType: "Evaluation", resourceId: id, previousState: { status: "submitted", totalScore: e.totalScore }, reason, requestId }, session);
  });
}

/** Voids an evaluation; the judge (still assigned) starts a fresh one. */
export async function voidEvaluation(actorOrNull: Actor | null, id: string, reason: string, requestId: string) {
  const { actor, e } = await staffEvaluation(actorOrNull, id);
  if (e.status === "voided") throw conflict("Already voided.");
  await withTransaction(async (session) => {
    const r = await Evaluation.updateOne({ _id: e._id, status: e.status }, { $set: { status: "voided" }, $push: { revisions: { revision: e.revision, submittedAt: e.submittedAt, scores: e.scores, generalFeedback: e.generalFeedback, totalScore: e.totalScore, rawScore: e.rawScore, reopenedAt: new Date(), reopenedBy: actor.userId, reason } } }, { session });
    if (!r.modifiedCount) throw conflict("This evaluation changed. Reload and try again.");
    await syncSubmissionStatus(e.submissionId, actor.userId, session);
    await audit({ ...ref(actor), action: "evaluation.void", resourceType: "Evaluation", resourceId: id, previousState: { status: e.status, totalScore: e.totalScore }, reason, requestId }, session);
  });
}
