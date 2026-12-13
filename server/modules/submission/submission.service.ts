import "server-only";
import { Types, type ClientSession } from "mongoose";
import { env } from "@/server/config/env";
import { withTransaction } from "@/server/database/transaction";
import { Participant } from "@/server/models/participant.model";
import { Segment } from "@/server/models/segment.model";
import { SEAT_HOLDING, SegmentRegistration } from "@/server/models/segment-registration.model";
import { EDITABLE, REVIEW_STATUSES, Submission } from "@/server/models/submission.model";
import { SubmissionForm } from "@/server/models/submission-form.model";
import { Team } from "@/server/models/team.model";
import { JudgeAssignment } from "@/server/models/judge-assignment.model";
import { Evaluation } from "@/server/models/evaluation.model";
import { User } from "@/server/models/user.model";
import { enqueue } from "@/server/integrations/queue/outbox";
import { audit } from "@/server/modules/audit/audit.service";
import { currentEvent, windowOpen } from "@/server/modules/event/event.service";
import type { ActorRef } from "@/server/modules/registration/registration.service";
import type { Actor } from "@/server/security/authentication";
import { can, requireAuth, requirePermission, scopeOf } from "@/server/security/authorization";
import { conflict, forbidden, invalid, notFound } from "@/server/utils/errors";
import { nextReference } from "@/server/utils/identifiers";
import { escapeRegex, pagination } from "@/server/utils/pagination";
import { answerProblems, publishProblems, type FormField } from "./submission.rules";
import { notify, usersOfOwners } from "@/server/modules/notification/notification.service";

type Id = Types.ObjectId | string;
type SubmissionDoc = NonNullable<Awaited<ReturnType<typeof loadSubmission>>>;
type SegmentDoc = NonNullable<Awaited<ReturnType<typeof segmentBySlug>>>;

const loadSubmission = (id: Id, s?: ClientSession) => Submission.findById(id).session(s ?? null).lean();
const loadForm = (segmentId: Id, s?: ClientSession) => SubmissionForm.findOne({ segmentId }).session(s ?? null).lean();
const same = (a: Id | null | undefined, b: Id | null | undefined) => !!a && !!b && String(a) === String(b);

async function segmentBySlug(slug: string, s?: ClientSession, opts: { published?: boolean } = { published: true }) {
  const ev = await currentEvent(s);
  return Segment.findOne({ eventId: ev._id, slug, ...(opts.published ? { publicationStatus: "published" } : {}) }).session(s ?? null).lean();
}

export const submissionsOpen = (seg: Pick<SegmentDoc, "submissionsOpen" | "submissionOpensAt" | "submissionClosesAt">, now = new Date()) =>
  windowOpen(seg.submissionsOpen, seg.submissionOpensAt, seg.submissionClosesAt, now);

/* ───────── views ───────── */

/** Participants never see internal notes. */
export function submissionDto(s: SubmissionDoc, opts: { staff?: boolean } = {}) {
  const lastSubmitted = s.versions.findLast((v) => v.kind === "submitted");
  return {
    id: String(s._id),
    submissionReference: s.submissionReference,
    segmentId: String(s.segmentId),
    ownerType: s.ownerType,
    teamId: s.teamId ? String(s.teamId) : null,
    participantId: s.participantId ? String(s.participantId) : null,
    title: s.title,
    formVersion: s.formVersion,
    // Staff review what was submitted; edits saved since then stay the participant's working copy.
    answers: ((opts.staff && lastSubmitted?.answers) || s.answers) as Record<string, unknown>,
    unsubmittedChanges: !!lastSubmitted && s.versions.at(-1)?.kind === "draft",
    status: s.status,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    submittedAt: s.submittedAt,
    versions: s.versions,
    statusHistory: s.statusHistory,
    ...(opts.staff ? { internalNotes: s.internalNotes } : {}),
  };
}
export type SubmissionDto = ReturnType<typeof submissionDto>;

/** The latest published snapshot of a segment's form, or null. Drafts are never served to participants. */
export async function publishedForm(segmentId: Id, s?: ClientSession) {
  const f = await loadForm(segmentId, s);
  const last = f?.publishedVersions.at(-1);
  return f && last ? { id: String(f._id), version: last.version ?? 1, publishedAt: last.publishedAt, fields: last.fields as FormField[] } : null;
}

export async function getPublishedFormBySlug(slug: string) {
  const seg = await segmentBySlug(slug);
  if (!seg) throw notFound("Segment");
  const form = await publishedForm(seg._id);
  return form && { ...form, segment: seg.slug };
}

/* ───────── ownership ───────── */

/** Who owns the caller's submission in this segment: their team if they have one, otherwise themselves. */
async function ownerFor(participantId: Id, seg: SegmentDoc, s: ClientSession) {
  const sr = await SegmentRegistration.findOne({ participantId, segmentId: seg._id, status: { $in: SEAT_HOLDING } }).session(s).lean();
  if (!sr) throw forbidden(`Register for ${seg.name} before submitting.`);
  if (sr.teamId) return { ownerType: "team" as const, teamId: sr.teamId, participantId: null };
  if (seg.teamRequired === true || seg.participationType === "team") throw forbidden("Join or create a team first. Team submissions are shared by every member.");
  return { ownerType: "individual" as const, teamId: null, participantId: new Types.ObjectId(String(participantId)) };
}

async function isOwner(sub: SubmissionDoc, participantId: Id | null | undefined, s?: ClientSession) {
  if (!participantId) return false;
  if (sub.ownerType === "individual") return same(sub.participantId, participantId);
  return !!(await Team.exists({ _id: sub.teamId, status: { $ne: "disbanded" }, "members.participantId": participantId }).session(s ?? null));
}

/** A submission the caller owns (directly or through their team), or any in a segment they hold submission.read for. Otherwise 404. */
export async function loadSubmissionFor(actorOrNull: Actor | null, id: string, opts: { ownerOnly?: boolean } = {}) {
  const actor = requireAuth(actorOrNull);
  if (!Types.ObjectId.isValid(id)) throw notFound("Submission");
  const sub = await loadSubmission(id);
  if (!sub) throw notFound("Submission");
  const participant = await Participant.findOne({ userId: actor.userId }).select("_id").lean();
  const owner = await isOwner(sub, participant?._id);
  const staff = !opts.ownerOnly && can(actor, "submission.read", { segmentId: String(sub.segmentId) });
  if (!owner && !staff) throw notFound("Submission");
  return { actor, sub, participantId: participant?._id ?? null, isOwner: owner, staff };
}

/* ───────── participant workflow ───────── */

/** Every segment the participant holds a seat in that has a published form, with its submission (or null). */
export async function mySubmissions(participantId: Id) {
  const srs = await SegmentRegistration.find({ participantId, status: { $in: SEAT_HOLDING } }).lean();
  const forms = await SubmissionForm.find({ segmentId: { $in: srs.map((r) => r.segmentId) }, "publishedVersions.0": { $exists: true } }).select("segmentId").lean();
  const withForm = srs.filter((r) => forms.some((f) => same(f.segmentId, r.segmentId)));
  if (!withForm.length) return [];
  const [segs, subs] = await Promise.all([
    Segment.find({ _id: { $in: withForm.map((r) => r.segmentId) }, publicationStatus: "published" }).lean(),
    Submission.find({
      $or: withForm.map((r) => (r.teamId ? { segmentId: r.segmentId, ownerType: "team", teamId: r.teamId } : { segmentId: r.segmentId, ownerType: "individual", participantId })),
    }).lean(),
  ]);
  return segs.map((seg) => {
    const sr = withForm.find((r) => same(r.segmentId, seg._id))!;
    const sub = subs.find((s) => same(s.segmentId, seg._id) && (sr.teamId ? same(s.teamId, sr.teamId) : same(s.participantId, participantId)));
    return {
      segment: seg.slug,
      ownerType: sr.teamId ? "team" : "individual",
      teamId: sr.teamId ? String(sr.teamId) : null,
      registeredAt: sr.registeredAt,
      open: submissionsOpen(seg),
      deadline: seg.submissionClosesAt,
      submission: sub ? submissionDto(sub) : null,
    };
  });
}

const titleOf = (title: string | undefined, answers: Record<string, unknown>, previous?: string) =>
  title?.trim() || (typeof answers.project_name === "string" && answers.project_name.trim()) || previous || "Untitled";

/** Creates or updates the caller's (or their team's) draft. Required fields may be empty; types and unknown keys are checked. */
export async function saveDraft(participantId: Id, input: { segment: string; answers: Record<string, unknown>; title?: string }, actor: ActorRef) {
  return withTransaction(async (session) => {
    const seg = await segmentBySlug(input.segment, session);
    if (!seg) throw notFound("Segment");
    if (!submissionsOpen(seg)) throw conflict(`Submissions are not open for ${seg.name}.`);
    const form = await publishedForm(seg._id, session);
    if (!form) throw conflict(`The submission form for ${seg.name} isn't published yet.`);
    const problems = answerProblems(form.fields, input.answers, { complete: false });
    if (problems.length) throw invalid(undefined, problems);
    const owner = await ownerFor(participantId, seg, session);
    const now = new Date();
    const version = (n: number) => ({ version: n, kind: "draft", savedAt: now, by: String(participantId), formVersion: form.version, answers: input.answers });
    const existing = await Submission.findOne({ segmentId: seg._id, ownerType: owner.ownerType, ...(owner.teamId ? { teamId: owner.teamId } : { participantId: owner.participantId }) }).session(session).lean();

    if (!existing) {
      const [doc] = await Submission.create(
        [{
          eventId: seg.eventId, segmentId: seg._id, submissionReference: await nextReference("submission", session), ...owner, title: titleOf(input.title, input.answers),
          formVersion: form.version, answers: input.answers, versions: [version(1)], statusHistory: [{ at: now, by: actor.userId ?? "system", to: "draft" }],
        }],
        { session },
      );
      await audit({ actorId: actor.userId, actorRole: actor.role, action: "submission.create_draft", resourceType: "Submission", resourceId: String(doc._id), newState: { segment: seg.slug }, requestId: actor.requestId }, session);
      return doc._id;
    }

    // ponytail: consecutive draft saves replace the last draft version; only submissions add history.
    const n = existing.versions.length;
    const last = existing.versions.at(-1);
    const set: Record<string, unknown> = { answers: input.answers, title: titleOf(input.title, input.answers, existing.title), formVersion: form.version };
    const update: Record<string, unknown> = { $set: set };
    if (last?.kind === "draft") set[`versions.${n - 1}`] = version(last.version ?? n);
    else update.$push = { versions: version(n + 1) };
    const r = await Submission.updateOne({ _id: existing._id, status: { $in: EDITABLE }, updatedAt: existing.updatedAt }, update, { session });
    if (!r.modifiedCount) {
      throw conflict(EDITABLE.includes(existing.status as (typeof EDITABLE)[number]) ? "A teammate saved this submission at the same moment. Reload and try again." : "This submission is locked while it's under review.");
    }
    return existing._id;
  });
}

/** Submits (or resubmits) the current answers. Every required field must be filled and the window must be open. */
export async function submit(sub: SubmissionDoc, participantId: Id, actor: ActorRef) {
  return withTransaction(async (session) => {
    // Defence in depth: routes already load the submission owner-only.
    if (!(await isOwner(sub, participantId, session))) throw notFound("Submission");
    const seg = (await Segment.findById(sub.segmentId).session(session).lean())!;
    if (seg.publicationStatus !== "published" || !submissionsOpen(seg)) throw conflict(`The submission window for ${seg.name} is closed.`);
    if (!EDITABLE.includes(sub.status as (typeof EDITABLE)[number])) throw conflict("This submission can't be changed right now.");
    const form = await publishedForm(seg._id, session);
    if (!form) throw conflict("The submission form isn't published.");
    const problems = answerProblems(form.fields, sub.answers as Record<string, unknown>, { complete: true });
    if (problems.length) throw invalid("Some required answers are missing or invalid.", problems);
    const to = sub.status === "draft" ? "submitted" : "resubmitted";
    const now = new Date();
    const r = await Submission.updateOne(
      { _id: sub._id, status: sub.status, updatedAt: sub.updatedAt },
      {
        $set: { status: to, submittedAt: now, formVersion: form.version },
        $push: {
          versions: { version: sub.versions.length + 1, kind: "submitted", savedAt: now, by: String(participantId), formVersion: form.version, answers: sub.answers },
          statusHistory: { at: now, by: actor.userId ?? "system", from: sub.status, to },
        },
      },
      { session },
    );
    if (!r.modifiedCount) throw conflict("The submission changed. Reload and try again.");
    const [who, user] = await Promise.all([
      Participant.findById(participantId).select("fullName").session(session).lean(),
      actor.userId ? User.findById(actor.userId).select("email").session(session).lean() : null,
    ]);
    if (user?.email) {
      const vars = { name: who?.fullName ?? "there", title: sub.title || "Untitled", reference: sub.submissionReference, segment: seg.name, url: `${env().APP_URL}/portal/submissions` };
      await enqueue("email.send", { to: user.email, template: "submissionReceived", vars }, `email:submission:${sub._id}:${sub.versions.length + 1}`, session);
    }
    await audit({ actorId: actor.userId, actorRole: actor.role, action: "submission.submit", resourceType: "Submission", resourceId: String(sub._id), previousState: { status: sub.status }, newState: { status: to, formVersion: form.version }, requestId: actor.requestId }, session);
  });
}

/* ───────── staff: forms ───────── */

async function segmentForStaff(actorOrNull: Actor | null, slug: string) {
  const seg = await segmentBySlug(slug, undefined, { published: false });
  if (!seg) throw notFound("Segment");
  const actor = requirePermission(actorOrNull, "segment.update", { segmentId: String(seg._id) });
  return { actor, seg };
}

const formDto = (f: Awaited<ReturnType<typeof loadForm>>, slug: string) =>
  f && {
    id: String(f._id), segment: slug, version: f.version, status: f.status, fields: f.fields as FormField[], updatedAt: f.updatedAt,
    publishedVersions: f.publishedVersions.map((p) => ({ version: p.version, publishedAt: p.publishedAt, fields: p.fields as FormField[] })),
  };

export async function getFormForStaff(actor: Actor | null, slug: string) {
  const { seg } = await segmentForStaff(actor, slug);
  return formDto(await loadForm(seg._id), seg.slug);
}

/** Saves the editable draft. Editing a published form starts the next version; published snapshots never change. */
export async function saveFormDraft(actorOrNull: Actor | null, slug: string, fields: FormField[], requestId: string) {
  const { actor, seg } = await segmentForStaff(actorOrNull, slug);
  return withTransaction(async (session) => {
    const current = await loadForm(seg._id, session);
    if (!current) {
      const [f] = await SubmissionForm.create([{ eventId: seg.eventId, segmentId: seg._id, fields, updatedBy: actor.userId }], { session });
      await Segment.updateOne({ _id: seg._id }, { $set: { submissionFormId: f._id } }, { session });
    } else {
      const r = await SubmissionForm.updateOne(
        { _id: current._id, version: current.version, status: current.status },
        { $set: { fields, updatedBy: actor.userId, status: "draft", version: current.status === "published" ? current.version + 1 : current.version } },
        { session },
      );
      if (!r.modifiedCount) throw conflict("Someone else changed this form. Reload and try again.");
    }
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: "form.save_draft", resourceType: "SubmissionForm", resourceId: String(seg._id), newState: { segment: seg.slug, fields: fields.length }, requestId }, session);
    return formDto(await loadForm(seg._id, session), seg.slug);
  });
}

export async function publishForm(actorOrNull: Actor | null, slug: string, requestId: string) {
  const { actor, seg } = await segmentForStaff(actorOrNull, slug);
  return withTransaction(async (session) => {
    const f = await loadForm(seg._id, session);
    if (!f) throw notFound("Form");
    if (f.status === "published") throw conflict("This version is already published. Edit the form to start a new version.");
    const problems = publishProblems(f.fields as FormField[], env().ENABLE_FILE_UPLOADS);
    if (problems.length) throw invalid("This form can't be published yet.", problems);
    const r = await SubmissionForm.updateOne(
      { _id: f._id, version: f.version, status: "draft" },
      { $set: { status: "published" }, $push: { publishedVersions: { version: f.version, publishedAt: new Date(), publishedBy: actor.userId, fields: f.fields } } },
      { session },
    );
    if (!r.modifiedCount) throw conflict("Someone else changed this form. Reload and try again.");
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: "form.publish", resourceType: "SubmissionForm", resourceId: String(f._id), newState: { segment: seg.slug, version: f.version }, requestId }, session);
    return formDto(await loadForm(seg._id, session), seg.slug);
  });
}

/* ───────── staff: review ───────── */

/** Staff moves. "evaluated" belongs to judging (phase 6); participants own draft/submitted/resubmitted. */
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
export const REVIEW_TRANSITIONS = {
  underReview: ["submitted", "resubmitted"],
  changesRequested: ["submitted", "resubmitted", "underReview"],
  accepted: ["submitted", "resubmitted", "underReview"],
  rejected: ["submitted", "resubmitted", "underReview", "accepted"],
} as const satisfies Record<ReviewStatus, readonly string[]>;

/** ?segment&status&q&page&pageSize&sort, limited to the segments the caller may read. Drafts are excluded unless asked for. */
export async function listSubmissionsAdmin(actor: Actor, params: URLSearchParams) {
  const scope = scopeOf(actor, "submission.read", "segmentIds");
  const page = pagination(params, ["updatedAt", "submittedAt", "title"], "-updatedAt");
  const filter: Record<string, unknown> = { status: params.get("status") || { $ne: "draft" } };
  if (scope !== "all") filter.segmentId = { $in: scope };
  const slug = params.get("segment");
  if (slug) {
    const seg = await Segment.findOne({ slug }).select("_id").lean();
    filter.segmentId = seg && (scope === "all" || scope.includes(String(seg._id))) ? seg._id : null;
  }
  const q = params.get("q")?.trim();
  if (q) filter.$or = [{ title: { $regex: escapeRegex(q), $options: "i" } }, { submissionReference: q.toUpperCase() }];
  const pid = params.get("participantId");
  if (pid) {
    // Their own submission plus their teams'. ponytail: a former team's submission drops off once they leave.
    const valid = Types.ObjectId.isValid(pid);
    const teamIds = valid ? (await Team.find({ "members.participantId": pid }).select("_id").lean()).map((t) => t._id) : [];
    filter.$and = [{ $or: [{ participantId: valid ? pid : null }, { teamId: { $in: teamIds } }] }];
  }
  const [subs, total] = await Promise.all([Submission.find(filter).sort(page.sort).skip(page.skip).limit(page.pageSize).lean(), Submission.countDocuments(filter)]);
  const [teams, people, segs, asg, done] = await Promise.all([
    Team.find({ _id: { $in: subs.map((s) => s.teamId).filter(Boolean) } }).select("name").lean(),
    Participant.find({ _id: { $in: subs.map((s) => s.participantId).filter(Boolean) } }).select("fullName").lean(),
    Segment.find({ _id: { $in: subs.map((s) => s.segmentId) } }).select("slug shortName name").lean(),
    JudgeAssignment.find({ submissionId: { $in: subs.map((s) => s._id) }, status: "active" }).select("submissionId judgeId").lean(),
    Evaluation.find({ submissionId: { $in: subs.map((s) => s._id) }, status: "submitted" }).select("judgeAssignmentId").lean(),
  ]);
  const judgeNames = new Map((await User.find({ _id: { $in: asg.map((a) => a.judgeId) } }).select("name").lean()).map((u) => [String(u._id), u.name]));
  const rows = subs.map((s) => {
    const seg = segs.find((x) => same(x._id, s.segmentId));
    return {
      ...submissionDto(s, { staff: true }),
      segment: seg?.slug ?? "",
      segmentName: seg?.shortName || seg?.name || "",
      ownerName: s.teamId ? teams.find((t) => same(t._id, s.teamId))?.name ?? "Team" : people.find((p) => same(p._id, s.participantId))?.fullName ?? "Participant",
      judges: asg.filter((a) => same(a.submissionId, s._id)).map((a) => ({ id: String(a.judgeId), name: judgeNames.get(String(a.judgeId)) ?? "Judge", assignmentId: String(a._id) })),
      evaluated: done.filter((e) => asg.some((a) => same(a._id, e.judgeAssignmentId) && same(a.submissionId, s._id))).length,
    };
  });
  return { rows, meta: page.meta(total) };
}

export async function setSubmissionStatus(actorOrNull: Actor | null, id: string, to: ReviewStatus, reason: string | null, requestId: string) {
  const { sub } = await loadSubmissionFor(actorOrNull, id);
  const actor = requirePermission(actorOrNull, "submission.review", { segmentId: String(sub.segmentId) });
  if ((to === "changesRequested" || to === "rejected") && !reason) throw invalid("Give the participants a reason.", [{ path: "reason", message: "required for this decision" }]);
  return withTransaction(async (session) => {
    const r = await Submission.updateOne(
      { _id: sub._id, status: { $in: REVIEW_TRANSITIONS[to] } },
      { $set: { status: to }, $push: { statusHistory: { at: new Date(), by: actor.userId, from: sub.status, to, reason: reason ?? undefined } } },
      { session },
    );
    if (!r.modifiedCount) throw conflict(`This submission is ${sub.status}; it can't move to ${to}.`);
    const copy: Partial<Record<ReviewStatus, string>> = { changesRequested: "Changes requested on your submission", accepted: "Your submission was accepted", rejected: "Your submission was not accepted" };
    if (copy[to]) {
      await notify(await usersOfOwners([sub], session), `submission:${sub._id}:${sub.statusHistory.length}`, { type: "submission", priority: to === "accepted" ? "normal" : "important", title: copy[to]!, message: reason ?? "", actionUrl: "/portal/submissions", resourceType: "Submission", resourceId: id }, session);
    }
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: `submission.${to}`, resourceType: "Submission", resourceId: id, previousState: { status: sub.status }, newState: { status: to }, reason, requestId }, session);
  });
}

export async function addSubmissionNote(actorOrNull: Actor | null, id: string, text: string, requestId: string) {
  const { sub } = await loadSubmissionFor(actorOrNull, id);
  const actor = requirePermission(actorOrNull, "submission.review", { segmentId: String(sub.segmentId) });
  await withTransaction(async (session) => {
    await Submission.updateOne({ _id: sub._id }, { $push: { internalNotes: { at: new Date(), by: actor.name, text } } }, { session });
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: "submission.add_note", resourceType: "Submission", resourceId: id, requestId }, session);
  });
}

/* ───────── rules acknowledgement ───────── */

export async function acknowledgeRules(participantId: Id, slug: string, actor: ActorRef) {
  return withTransaction(async (session) => {
    const seg = await segmentBySlug(slug, session);
    if (!seg) throw notFound("Segment");
    const filter = { participantId, segmentId: seg._id, status: { $in: SEAT_HOLDING } };
    // First acknowledgement wins; repeating it is a no-op.
    await SegmentRegistration.updateOne({ ...filter, rulesAcknowledgedAt: null }, { $set: { rulesAcknowledgedAt: new Date() } }, { session });
    const sr = await SegmentRegistration.findOne(filter).session(session).lean();
    if (!sr) throw notFound("Segment registration");
    await audit({ actorId: actor.userId, actorRole: actor.role, action: "segment_registration.acknowledge_rules", resourceType: "Segment", resourceId: String(seg._id), newState: { participantId: String(participantId) }, requestId: actor.requestId }, session);
    return { rulesAcknowledgedAt: sr.rulesAcknowledgedAt };
  });
}
