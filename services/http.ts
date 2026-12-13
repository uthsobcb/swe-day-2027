"use client";

/**
 * Live implementation of EventService over /api/v1. The server decides everything (fees,
 * eligibility, permissions); this file only moves data and maps backend shapes to the UI's types.
 * Methods whose backend phase has not shipped reject with `unavailable`, so screens show an
 * honest error state instead of invented data.
 */
import { signIn, signOut } from "next-auth/react";
import type {
  AccountStatus, AnswerValue, AuditLog, CheckIn, Participant, ParticipantCategory, Payment, PaymentStatus, Permission, Registration, RegistrationStatus,
  Role, ScheduleActivity, SegmentAdmin, SegmentRegistration, Submission, SubmissionField, SubmissionForm, SubmissionStatus, TeamInvitation, TeamStatus,
  Ticket, TicketStatus, User, Evaluation, Result, ResultSet, Rubric, RubricCriterion, Announcement, AppNotification, Certificate, NotificationKind, EventSettingsView, Integrations, PaymentAccount, PaymentOptions,
} from "@/types/platform";
import type { Accent, SegmentCategory, VenueId, ScheduleCategory } from "@/types";
import type { AdminAnalytics, EventService, ParticipantDetail, ParticipantSegment, RegistrationRow, SegmentView, Session, SubmissionRow, TeamView } from "./contracts";
import { ServiceError, type ServiceErrorCode } from "./errors";
import { segments as configSegments } from "@/config/segments";
import { bumpData, useSessionStore } from "@/stores/session-store";

/* ───────── transport ───────── */

const CODES: Record<number, ServiceErrorCode> = { 400: "validation", 401: "unauthenticated", 403: "forbidden", 404: "not_found", 409: "conflict", 413: "validation", 415: "validation", 422: "validation", 429: "rate_limited", 503: "unavailable" };

type Envelope<T> = { success: true; data: T; meta: { requestId: string; total?: number; totalPages?: number } } | { success: false; error: { code: string; message: string; details?: { path?: string; message: string }[] } };

async function call<T>(method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: unknown): Promise<{ data: T; meta: Extract<Envelope<T>, { success: true }>["meta"] }> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ServiceError("network", "Can't reach the server. Check your connection; nothing was saved.");
  }
  const json = (await res.json().catch(() => null)) as Envelope<T> | null;
  if (!res.ok || !json?.success) {
    const err = json && !json.success ? json.error : null;
    if (res.status === 401 && useSessionStore.getState().session) useSessionStore.setState({ session: null });
    throw new ServiceError(CODES[res.status] ?? "network", err?.message ?? "Something went wrong. Please try again.", err?.details ?? []);
  }
  if (method !== "GET") bumpData();
  return { data: json.data, meta: json.meta };
}
const get = async <T,>(path: string) => (await call<T>("GET", path)).data;
const post = async <T,>(path: string, body: unknown = {}) => (await call<T>("POST", path, body)).data;
const patch = async <T,>(path: string, body: unknown) => (await call<T>("PATCH", path, body)).data;
const put = async <T,>(path: string, body: unknown) => (await call<T>("PUT", path, body)).data;
const del = async <T,>(path: string) => (await call<T>("DELETE", path)).data;

/** Every page of an admin list (the admin tables filter client-side). */
async function allPages<T>(path: string) {
  const rows: T[] = [];
  for (let page = 1; ; page++) {
    const { data, meta } = await call<T[]>("GET", `${path}${path.includes("?") ? "&" : "?"}page=${page}&pageSize=100`);
    rows.push(...data);
    if (page >= (meta.totalPages ?? 1)) return rows;
  }
}

const notYet = (what: string) => () => Promise.reject(new ServiceError("unavailable", `${what} isn't connected to the live system yet.`));

/* ───────── backend shapes (subset used here) ───────── */

type BRole = "participant" | "superAdmin" | "eventAdmin" | "registrationManager" | "financeManager" | "segmentCoordinator" | "judge" | "checkInVolunteer" | "resourceVolunteer" | "contentManager";
type BParticipant = {
  _id: string; userId: string; participantReference: string; fullName: string; studentId: string; university: string; department: string; batch: string; phone: string;
  participantCategory: string; tShirtSize: string | null; dietaryPreference: string; accessibilityRequirements: string; createdAt: string;
  email?: string; emailVerified?: boolean; accountStatus?: string;
};
type BUser = { _id: string; name: string; email: string; primaryRole: BRole; accountStatus: string; emailVerifiedAt: string | null; imageUrl?: string | null };
type BRegistration = {
  _id: string; registrationReference: string; participantId: string; registrationStatus: string; paymentStatus: string; verificationStatus: string;
  feeSnapshot?: { amountMinorUnits: number }; registeredAt: string | null; createdAt: string; confirmedAt?: string | null;
  statusHistory?: { at: string; by: string; from?: string; to: string; reason?: string }[];
};
type BSegment = {
  id: string; slug: string; name: string; shortName: string; description: string; category: string; accentColor: string; accentColor2: string | null; workflow: string; participationType: string | null;
  team: { required: boolean | null; maximumSize: number | null }; registration: { state: string; closesAt: string | null; capacity: number | null };
  submissions: { state: string; closesAt: string | null }; venues: string[]; externalUrl: string | null; lifecycleStatus: string;
  /** Admin responses only. */
  publicationStatus?: "draft" | "published"; coordinatorIds?: string[]; judgeIds?: string[];
};
type BSchedule = { key: string; title: string; description: string; localStartTime: string; localEndTime: string; category: string; segments: string[]; venues: string[] };
type BSegmentReg = { id: string; status: string; registeredAt: string; rulesAcknowledgedAt: string | null; segment?: { slug: string } };

/* ───────── mapping ───────── */

const ROLE: Record<BRole, Role> = {
  participant: "participant", superAdmin: "super_admin", eventAdmin: "admin", registrationManager: "admin", financeManager: "admin", contentManager: "admin",
  segmentCoordinator: "coordinator", judge: "judge", checkInVolunteer: "volunteer", resourceVolunteer: "volunteer",
};
/** Backend permission → the UI permission that gates the same screen. */
const PERM: Record<string, Permission> = {
  "participant.read": "participants.view", "participant.update": "participants.edit", "payment.verify": "payments.manage", "checkpoint.verify": "tickets.verify",
  "segment.update": "segments.manage", "submission.review": "submissions.review", "judge.assign": "judges.assign", "evaluation.submit": "evaluations.submit",
  "result.publish": "results.publish", "announcement.manage": "announcements.manage", "report.export": "records.export", "staff.manage": "staff.manage",
};
const CATEGORY_TO_UI: Record<string, ParticipantCategory> = { student: "Student", faculty: "Faculty", alumni: "Alumni", guest: "Guest", externalParticipant: "Guest" };
const CATEGORY_FROM_UI: Record<ParticipantCategory, string> = { Student: "student", Faculty: "faculty", Alumni: "alumni", Guest: "guest" };
const ACCOUNT: Record<string, AccountStatus> = { active: "active", pendingVerification: "pending_verification", suspended: "suspended", disabled: "suspended" };
const PAYMENT: Record<string, PaymentStatus> = { notRequired: "not_required", pending: "pending", verified: "verified", waived: "waived", rejected: "rejected", refunded: "refunded" };
const SEG_REG: Record<string, SegmentRegistration["status"]> = { pending: "pending_approval", approved: "approved", rejected: "rejected", withdrawn: "withdrawn", disqualified: "disqualified" };
const WINDOW: Record<string, SegmentAdmin["registration"]> = { open: "open", closed: "closed", notOpen: "not_open" };

function registrationStatus(r: Pick<BRegistration, "registrationStatus" | "verificationStatus">): RegistrationStatus {
  if (r.registrationStatus === "confirmed") return "approved";
  if (r.registrationStatus === "pending" && r.verificationStatus === "correctionRequested") return "correction_requested";
  if (r.registrationStatus === "rejected" || r.registrationStatus === "cancelled") return r.registrationStatus;
  return "pending";
}

/** Until tickets ship (phase 3) the ticket state is the registration's progress toward one. */
function derivedTicketStatus(r: BRegistration | null): TicketStatus {
  if (!r || r.registrationStatus === "draft") return "registration_pending";
  if (r.registrationStatus === "rejected" || r.registrationStatus === "cancelled") return "cancelled";
  if (r.verificationStatus === "correctionRequested") return "verification_pending";
  if (r.paymentStatus === "pending") return "payment_pending";
  return "registration_pending";
}

function toParticipant(p: BParticipant, extra: Partial<Participant> = {}): Participant {
  return {
    id: p._id, userId: p.userId, ref: p.participantReference, fullName: p.fullName, studentId: p.studentId, email: p.email ?? "", phone: p.phone, department: p.department,
    university: p.university, batch: p.batch, category: CATEGORY_TO_UI[p.participantCategory] ?? "Guest", tshirt: (p.tShirtSize ?? "") as Participant["tshirt"],
    dietary: p.dietaryPreference, accessibility: p.accessibilityRequirements, emailVerified: !!p.emailVerified, accountStatus: ACCOUNT[p.accountStatus ?? ""] ?? "active",
    createdAt: p.createdAt, notes: [], ...extra,
  };
}

function toRegistration(r: BRegistration): Registration {
  return { id: r._id, participantId: r.participantId, ref: r.registrationReference, createdAt: r.createdAt, status: registrationStatus(r), history: (r.statusHistory ?? []).map((h) => ({ ...h, to: h.to })) };
}

function toSegmentView(s: BSegment): SegmentView {
  return {
    slug: s.slug, name: s.name, short: s.shortName || s.name, category: s.category as SegmentCategory, accent: s.accentColor as Accent, accent2: (s.accentColor2 ?? undefined) as Accent | undefined,
    description: s.description, custom: !configSegments.some((c) => c.slug === s.slug),
    admin: {
      slug: s.slug, published: (s.publicationStatus ?? "published") === "published", archived: s.lifecycleStatus === "archived", registration: WINDOW[s.registration.state] ?? "not_open", submissions: WINDOW[s.submissions.state] ?? "not_open",
      capacity: s.registration.capacity, registrationDeadline: s.registration.closesAt, submissionDeadline: s.submissions.closesAt, coordinatorIds: s.coordinatorIds ?? [], judgeIds: s.judgeIds ?? [],
      venueIds: s.venues as VenueId[], workflow: s.workflow as SegmentAdmin["workflow"], teamBased: !!s.team.required || s.participationType === "team" || s.participationType === "both", teamMax: s.team.maximumSize, externalUrl: s.externalUrl,
    },
  };
}

const toActivity = (a: BSchedule): ScheduleActivity => ({
  id: a.key, start: a.localStartTime, end: a.localEndTime, title: a.title, venues: a.venues as VenueId[], category: a.category as ScheduleCategory,
  segments: a.segments.length ? a.segments : undefined, description: a.description || undefined, published: true,
});

const toSegmentRegistration = (sr: BSegmentReg, participantId: string): SegmentRegistration => ({
  id: sr.id, participantId, segmentSlug: sr.segment?.slug ?? "", status: SEG_REG[sr.status] ?? "pending_approval", at: sr.registeredAt, rulesAcknowledged: !!sr.rulesAcknowledgedAt,
});

/** The UI's payment card, derived from the registration until the payment module ships (phase 3/5). */
const derivedPayment = (r: BRegistration): Payment => ({
  id: "", ref: "", registrationId: r._id, participantId: r.participantId, method: "", expected: (r.feeSnapshot?.amountMinorUnits ?? 0) / 100, received: 0, transactionRef: "",
  status: PAYMENT[r.paymentStatus] ?? "pending", history: [],
});
type BPayment = {
  id: string; paymentReference: string; registrationId: string; participantId: string; method: string; amountMinorUnits: number; providerTransactionId: string | null;
  status: string; statusHistory: BHistory[]; participantName?: string; registrationReference?: string; rejectionReason?: string | null; purpose?: string;
};
const toPayment = (p: BPayment): Payment => ({
  id: p.id, ref: p.paymentReference, registrationId: p.registrationId, participantId: p.participantId, method: p.method || "—", expected: p.amountMinorUnits / 100,
  received: p.status === "verified" ? p.amountMinorUnits / 100 : 0, transactionRef: p.providerTransactionId ?? "", status: PAYMENT[p.status] ?? "pending", history: toHistory(p.statusHistory), rejectionReason: p.rejectionReason ?? undefined, purpose: p.purpose,
});
const PAY_ACTION: Partial<Record<PaymentStatus, string>> = { verified: "verify", rejected: "reject", waived: "waive", refunded: "refund" };

/** Backend roles ↔ the staff-role ids the admin UI uses (config/roles.ts). */
const STAFF_ROLE_ID: Record<Exclude<BRole, "participant">, string> = {
  superAdmin: "role-super", eventAdmin: "role-admin", registrationManager: "role-registration", financeManager: "role-finance", segmentCoordinator: "role-coordinator",
  judge: "role-judge", checkInVolunteer: "role-checkin", resourceVolunteer: "role-resources", contentManager: "role-content",
};
const roleFromId = (id: string) => (Object.entries(STAFF_ROLE_ID).find(([, v]) => v === id)?.[0] ?? id) as Exclude<BRole, "participant">;
type BStaff = { id: string; name: string; email: string; primaryRole: BRole; assignments: { id: string; role: Exclude<BRole, "participant">; segments: { slug: string }[]; checkpoints: { slug: string }[] }[] };
const toStaffUser = (u: BStaff): User => {
  const a = u.assignments[0];
  return {
    id: u.id, name: u.name, email: u.email, role: ROLE[a?.role ?? u.primaryRole] ?? "admin", staffRoleId: a ? STAFF_ROLE_ID[a.role] : undefined,
    segmentScopes: a?.segments.map((x) => x.slug) ?? [], checkpointScopes: a?.checkpoints.map((x) => x.slug) ?? [],
  };
};

/* comms & certificates */
type BAnnouncement = { id: string; title: string; message: string; priority: Announcement["priority"]; audience: Announcement["audience"]; segment: string | null; pinned: boolean; status: Announcement["status"]; scheduledAt: string | null; publishedAt: string | null; expiresAt: string | null; createdAt: string; createdBy?: string };
const toAnnouncement = (a: BAnnouncement): Announcement => ({
  id: a.id, title: a.title, message: a.message, priority: a.priority, audience: a.audience, segmentSlug: a.segment ?? undefined, attachments: [], status: a.status, pinned: a.pinned,
  publishAt: a.scheduledAt ?? a.publishedAt, expiresAt: a.expiresAt, createdAt: a.createdAt, authorId: a.createdBy ?? "",
});
type BCertificate = { id: string; reference: string; participantId: string; type: Certificate["category"]; segment: string | null; title: string; status: Certificate["status"]; issuedAt: string | null };
const toCertificate = (c: BCertificate, participantId: string): Certificate => ({
  id: c.id, ref: c.reference, participantId, category: c.type, segmentSlug: c.segment ?? undefined, title: c.title, status: c.status, issuedAt: c.issuedAt ?? undefined,
});

/* judging */
type BCriterion = { criterionId: string; name: string; description: string; maximumPoints: number; weight: number; scoringInstructions: string; performanceLevels: { label: string; points: number }[]; feedbackRequired: boolean };
type BRubric = { id?: string; segment: string; version: number; status: "draft" | "published"; criteria: BCriterion[]; updatedAt?: string };
const toRubric = (r: BRubric): Rubric => ({
  id: r.id ?? `${r.segment}-v${r.version}`, segmentSlug: r.segment, version: r.version, status: r.status, updatedAt: r.updatedAt ?? "",
  criteria: r.criteria.map((c) => ({ id: c.criterionId, name: c.name, description: c.description, maxScore: c.maximumPoints, weight: c.weight, instructions: c.scoringInstructions, levels: c.performanceLevels.map((l) => ({ label: l.label, score: l.points })), requireFeedback: c.feedbackRequired })),
});
const fromCriterion = (c: RubricCriterion): BCriterion => ({
  criterionId: c.id, name: c.name, description: c.description, maximumPoints: c.maxScore, weight: c.weight, scoringInstructions: c.instructions,
  performanceLevels: c.levels.map((l) => ({ label: l.label, points: l.score })), feedbackRequired: c.requireFeedback,
});
type BEvaluation = { id: string; judgeId: string; submissionId: string; rubricVersion: number; scores: { criterionId: string; awardedPoints: number; feedback: string }[]; generalFeedback: string; status: string; updatedAt: string };
const toEvaluation = (e: BEvaluation): Evaluation => ({
  id: e.id, judgeId: e.judgeId, submissionId: e.submissionId, rubricVersion: e.rubricVersion, overall: e.generalFeedback, updatedAt: e.updatedAt,
  scores: Object.fromEntries(e.scores.map((x) => [x.criterionId, x.awardedPoints])), feedback: Object.fromEntries(e.scores.filter((x) => x.feedback).map((x) => [x.criterionId, x.feedback])),
  status: e.status === "reopened" ? "correction_requested" : (e.status as Evaluation["status"]),
});
/** Only scored criteria are sent; feedback rides along with its score. */
const evalBody = (i: Pick<Evaluation, "submissionId" | "scores" | "feedback" | "overall">) => ({
  submissionId: i.submissionId, generalFeedback: i.overall ?? "",
  scores: Object.entries(i.scores).filter(([, v]) => typeof v === "number" && Number.isFinite(v)).map(([criterionId, awardedPoints]) => ({ criterionId, awardedPoints, feedback: i.feedback[criterionId] ?? "" })),
});
type BAssignment = { assignmentId: string; deadline: string | null; segment: string; evaluation: BEvaluation | null; submission: { id: string; submissionReference: string; title: string; ownerType: "team" | "individual"; formVersion: number; answers: Record<string, AnswerValue>; status: string; submittedAt: string | null; createdAt: string; updatedAt: string } };

const derivedTicket = (r: BRegistration | null, participantId: string): Ticket => ({
  id: "", participantId, passNo: "", credential: "", status: derivedTicketStatus(r), issuedAt: null, version: 0, revokedCredentials: [], history: [],
});

/* ───────── tickets & check-in ───────── */

type BTicketCheckIn = { id: string; checkpoint: string; checkpointName?: string; location: string; at: string; by?: string };
type BHistory = { at: string; by: string | null; from?: string; to: string; reason?: string | null };
type BTicketMine = { id: string; ticketReference: string; status: string; credentialVersion: number; issuedAt: string; qrPayload: string | null; statusHistory: BHistory[]; checkIns: BTicketCheckIn[] };
type BTicketAdmin = {
  _id: string; participantId: string; ticketReference: string; status: string; credentialVersion: number; issuedAt: string; statusHistory: BHistory[]; revokedCredentialCount: number;
  participant?: { fullName: string; participantCategory: string } | null; checkIns?: BTicketCheckIn[];
};
type BPerson = { id: string; fullName: string; category: string; department: string; participantReference: string; segments?: string[] };
type BVerify = {
  result: string; message: string; checkpoint: { slug: string; name: string }; participant: BPerson | null;
  ticket: { id: string; ticketReference: string; status: string; credentialVersion: number } | null; previous: { at: string; by: string } | null;
};

const QR_PREFIX = "SWE27:";
/** The UI shows "checked in" once the main entrance has been passed; the server keeps that in CheckIn records. */
function ticketStatus(status: string, checkIns: { checkpoint: string }[] = []): TicketStatus {
  if (status === "active") return checkIns.some((c) => c.checkpoint === "main") ? "checked_in" : "valid";
  return status === "suspended" ? "suspended" : "cancelled";
}
const toHistory = (h: BHistory[]) => h.map((x) => ({ at: x.at, by: x.by ?? "system", from: x.from, to: x.to, reason: x.reason ?? undefined }));
const toCheckIn = (c: BTicketCheckIn, ticketId: string, participantId: string): CheckIn => ({ id: c.id, ticketId, participantId, checkpoint: c.checkpoint as CheckIn["checkpoint"], at: c.at, by: c.by ?? "", location: c.location });

function adminTicket(t: BTicketAdmin): Ticket & { name: string; category: Participant["category"]; checkIns: CheckIn[] } {
  const checkIns = (t.checkIns ?? []).map((c) => toCheckIn(c, t._id, t.participantId));
  return {
    id: t._id, participantId: t.participantId, passNo: t.ticketReference,
    // Staff never receive the credential; they see which version is live and how many were rotated out.
    credential: `v${t.credentialVersion}`, revokedCredentials: Array.from({ length: t.revokedCredentialCount }, (_, i) => `v${i + 1}`),
    status: ticketStatus(t.status, checkIns), issuedAt: t.issuedAt, version: t.credentialVersion, history: toHistory(t.statusHistory),
    name: t.participant?.fullName ?? "", category: CATEGORY_TO_UI[t.participant?.participantCategory ?? ""] ?? "Guest", checkIns,
  };
}

const personToParticipant = (p: BPerson): Participant => ({
  id: p.id, userId: "", ref: p.participantReference, fullName: p.fullName, studentId: "", email: "", phone: "", department: p.department, university: "", batch: "",
  category: CATEGORY_TO_UI[p.category] ?? "Guest", tshirt: "" as Participant["tshirt"], dietary: "", accessibility: "", emailVerified: true, accountStatus: "active", createdAt: "", notes: [],
});

// ponytail: per-tab memory of the last scan. confirm re-sends the scanned input so the server revalidates it.
const scannedInput = new Map<string, string>();
const scannedSegments = new Map<string, string[]>();

/* ───────── teams & submissions ───────── */

type BSubmission = {
  id: string; submissionReference: string; ownerType: "team" | "individual"; teamId: string | null; participantId: string | null; title: string; formVersion: number;
  answers: Record<string, AnswerValue>; status: string; createdAt: string; updatedAt: string; submittedAt: string | null;
  versions: { version: number; kind: "draft" | "submitted"; savedAt: string; by: string; answers: Record<string, AnswerValue> }[];
  statusHistory: BHistory[]; internalNotes?: { at: string; by: string; text: string }[]; unsubmittedChanges?: boolean;
};
type BTeam = {
  id: string; teamReference: string; name: string; description: string; segment: string; leaderId: string; joinCode: string | null; status: string; createdAt: string;
  statusHistory: BHistory[]; members: { participantId: string; role: "leader" | "member"; joinedAt: string; name: string; participantReference: string }[];
  invitations: BInvitation[]; submission: BSubmission | null; flag?: { reason: string } | null;
};
type BInvitation = { id: string; teamId?: string; participantId: string; invitedBy: string; status: TeamInvitation["status"]; createdAt: string; name?: string };
type BForm = { id: string; segment: string; version: number; status?: "draft" | "published"; fields: SubmissionField[]; updatedAt?: string; publishedAt?: string; publishedVersions?: { version: number; publishedAt: string; fields: SubmissionField[] }[] };

const SUB_STATUS: Record<string, SubmissionStatus> = { underReview: "under_review", changesRequested: "changes_requested" };
const SUB_STATUS_API: Partial<Record<SubmissionStatus, string>> = { under_review: "underReview", changes_requested: "changesRequested", accepted: "accepted", rejected: "rejected" };
const TEAM_STATUS = (s: string) => (s === "correctionRequested" ? "correction_requested" : s) as TeamStatus;

const toSubmission = (s: BSubmission, segmentSlug: string): Submission => ({
  id: s.id, ref: s.submissionReference, segmentSlug, formVersion: s.formVersion, ownerType: s.ownerType, teamId: s.teamId ?? undefined, participantId: s.participantId ?? undefined,
  title: s.title, answers: s.answers, status: SUB_STATUS[s.status] ?? (s.status as SubmissionStatus), createdAt: s.createdAt, updatedAt: s.updatedAt, submittedAt: s.submittedAt ?? undefined,
  versions: s.versions, history: toHistory(s.statusHistory).map((h) => ({ ...h, to: SUB_STATUS[h.to] ?? h.to, from: h.from && (SUB_STATUS[h.from] ?? h.from) })),
  internalNotes: (s.internalNotes ?? []).map((n, i) => ({ id: `${s.id}-${i}`, ...n })), unsubmittedChanges: s.unsubmittedChanges,
});

const toInvitation = (i: BInvitation, teamId: string): TeamInvitation => ({ id: i.id, teamId: i.teamId ?? teamId, participantId: i.participantId, invitedBy: i.invitedBy, status: i.status, at: i.createdAt });

async function segmentViews() {
  return new Map((await get<BSegment[]>("/segments")).map((s) => [s.slug, toSegmentView(s)]));
}

function toTeamView(t: BTeam, segs: Map<string, SegmentView>): TeamView {
  return {
    id: t.id, ref: t.teamReference, name: t.name, segmentSlug: t.segment, description: t.description, leaderId: t.leaderId, code: t.joinCode ?? "", status: TEAM_STATUS(t.status),
    createdAt: t.createdAt, history: toHistory(t.statusHistory).map((h) => ({ ...h, to: TEAM_STATUS(h.to), from: h.from && TEAM_STATUS(h.from) })),
    members: t.members.map((m) => ({ teamId: t.id, participantId: m.participantId, role: m.role, joinedAt: m.joinedAt, name: m.name, ref: m.participantReference })),
    invitations: t.invitations.map((i) => ({ ...toInvitation(i, t.id), name: i.name ?? "" })),
    segment: segs.get(t.segment) ?? ({ slug: t.segment, name: t.segment, short: t.segment } as SegmentView),
    submission: t.submission ? toSubmission(t.submission, t.segment) : null,
    flagged: t.flag?.reason,
  };
}

const toForm = (f: BForm): SubmissionForm => ({
  id: f.id, segmentSlug: f.segment, version: f.version, status: f.status ?? "published", fields: f.fields, updatedAt: f.updatedAt ?? f.publishedAt ?? "",
  publishedVersions: f.publishedVersions ?? [{ version: f.version, publishedAt: f.publishedAt ?? "", fields: f.fields }],
});

type BMySubmission = { segment: string; ownerType: "team" | "individual"; teamId: string | null; registeredAt: string; open: boolean; deadline: string | null; submission: BSubmission | null };

/** A segment with a published form but nothing saved yet shows as "not started", as the demo does. */
function mySubmission(r: BMySubmission, participantId: string): Submission {
  if (r.submission) return toSubmission(r.submission, r.segment);
  return {
    id: `new:${r.segment}`, ref: "—", segmentSlug: r.segment, formVersion: 0, ownerType: r.ownerType, teamId: r.teamId ?? undefined, participantId: r.teamId ? undefined : participantId,
    title: "", answers: {}, status: !r.open && r.deadline && new Date(r.deadline) <= new Date() ? "closed" : "not_started", createdAt: r.registeredAt, updatedAt: r.registeredAt, versions: [], history: [], internalNotes: [],
  };
}

/* ───────── session ───────── */

type Me = { user: BUser; participant: BParticipant | null; roles: BRole[]; permissions: string[] };

async function loadSession(): Promise<Session | null> {
  try {
    const me = await get<Me>("/auth/me");
    const role = me.roles.includes("superAdmin") ? "super_admin" : ROLE[me.roles.find((r) => r !== "participant") ?? me.user.primaryRole] ?? "participant";
    const user: User = { id: me.user._id, name: me.user.name, email: me.user.email, role, participantId: me.participant?._id, segmentScopes: [], image: me.user.imageUrl ?? undefined };
    const participant = me.participant
      ? toParticipant(me.participant, { email: me.user.email, emailVerified: !!me.user.emailVerifiedAt, accountStatus: ACCOUNT[me.user.accountStatus] ?? "active" })
      : null;
    return { user, participant, permissions: [...new Set(me.permissions.map((p) => PERM[p]).filter(Boolean))] };
  } catch (e) {
    if (e instanceof ServiceError && e.code === "unauthenticated") return null;
    throw e;
  }
}

/** Loads the session into the store; call once per app shell and after sign-in/out. */
export async function refreshSession() {
  const session = await loadSession();
  useSessionStore.setState((s) => ({ session, hydrated: true, version: s.version + 1 }));
  return session;
}

async function credentialsSignIn(email: string, password: string) {
  const r = await signIn("credentials", { email, password, redirect: false });
  if (r?.error) {
    throw r.code === "rate_limited"
      ? new ServiceError("rate_limited", "Too many sign-in attempts. Wait a few minutes and try again.")
      : new ServiceError("validation", "That email and password don't match an active account.");
  }
  const s = await refreshSession();
  if (!s) throw new ServiceError("unauthenticated", "Signed in, but the session could not be loaded. Please try again.");
  return s;
}

const requireParticipant = () => {
  const p = useSessionStore.getState().session?.participant;
  if (!p) throw new ServiceError("unauthenticated", "Please sign in with a participant account.");
  return p;
};

/* ───────── service ───────── */

const implemented: Partial<EventService> = {
  getSession: () => loadSession(),
  login: credentialsSignIn,
  logout: async () => {
    await signOut({ redirect: false });
    useSessionStore.setState((s) => ({ session: null, version: s.version + 1 }));
  },

  async registerParticipant(input) {
    const out = await post<{ userId: string; participantId: string; participantReference: string; registrationReference: string | null }>("/auth/register", {
      name: input.fullName.trim(),
      email: input.email.trim(),
      ...(input.authMethod === "password" && input.password ? { password: input.password } : {}),
      participant: {
        fullName: input.fullName.trim(), studentId: input.studentId.trim() || undefined, university: input.university.trim(), department: input.department.trim(),
        batch: input.batch.trim() || undefined, phone: input.phone.trim(), participantCategory: CATEGORY_FROM_UI[input.category],
        tShirtSize: input.tshirt || null, dietaryPreference: input.dietary.trim(), accessibilityRequirements: input.accessibility.trim(),
      },
      segments: input.segments,
      ...(input.payment ? { payment: input.payment } : {}),
    });
    const signedIn = input.authMethod === "password" && !!input.password && !!(await credentialsSignIn(input.email, input.password).catch(() => null));
    const now = new Date().toISOString();
    const participant: Participant = {
      id: out.participantId, userId: out.userId, ref: out.participantReference, fullName: input.fullName, studentId: input.studentId, email: input.email, phone: input.phone,
      department: input.department, university: input.university, batch: input.batch, category: input.category, tshirt: input.tshirt, dietary: input.dietary,
      accessibility: input.accessibility, emailVerified: false, accountStatus: "pending_verification", createdAt: now, notes: [],
    };
    const registration: Registration = { id: "", participantId: out.participantId, ref: out.registrationReference ?? "", createdAt: now, status: "pending", history: [] };
    return { participant, registration, ticket: null, signedIn };
  },
  verifyEmail: async (token) => {
    await post("/auth/verify-email", { token });
    if (useSessionStore.getState().session) await refreshSession();
  },
  resendVerification: (email) => post("/auth/resend-verification", { email }).then(() => undefined),
  requestPasswordReset: (email) => post("/auth/forgot-password", { email }).then(() => undefined),
  resetPassword: (token, password) => post("/auth/reset-password", { token, password }).then(() => undefined),
  async changePassword(current, next) {
    const email = useSessionStore.getState().session?.user.email;
    await post("/auth/change-password", { currentPassword: current, newPassword: next });
    // The server ended every session (including this one); sign straight back in with the new password.
    if (email) await credentialsSignIn(email, next);
  },

  async getParticipant(id) {
    // Staff (who have no participant profile) and anyone viewing someone else go through the admin API.
    const me = useSessionStore.getState().session?.participant;
    if (id !== me?.id) return toParticipant((await get<{ participant: BParticipant }>(`/admin/participants/${id}`)).participant);
    return toParticipant(await get<BParticipant>("/participants/me"));
  },
  async updateParticipant(id, p) {
    if (id !== requireParticipant().id) throw new ServiceError("unavailable", "Editing other participants isn't connected to the live system yet.");
    const body: Record<string, unknown> = {};
    const map: [keyof Participant, string, (v: never) => unknown][] = [
      ["fullName", "fullName", (v: string) => v.trim()], ["studentId", "studentId", (v: string) => v.trim()], ["phone", "phone", (v: string) => v.trim()],
      ["department", "department", (v: string) => v.trim()], ["university", "university", (v: string) => v.trim()], ["batch", "batch", (v: string) => v.trim()],
      ["category", "participantCategory", (v: ParticipantCategory) => CATEGORY_FROM_UI[v]], ["tshirt", "tShirtSize", (v: string) => v || null],
      ["dietary", "dietaryPreference", (v: string) => v], ["accessibility", "accessibilityRequirements", (v: string) => v],
    ];
    for (const [ui, api, fn] of map) if (p[ui] !== undefined) body[api] = fn(p[ui] as never);
    const out = toParticipant(await patch<BParticipant>("/participants/me", body));
    await refreshSession();
    return out;
  },

  async getSegments(opts) {
    const pub = await get<BSegment[]>("/segments");
    if (!opts?.includeUnpublished) return pub.map(toSegmentView);
    // Staff see every segment they configure (drafts included) plus everything published.
    const mine = await get<BSegment[]>("/admin/segments").catch(() => [] as BSegment[]);
    return [...mine, ...pub.filter((p) => !mine.some((m) => m.slug === p.slug))].map(toSegmentView);
  },
  async getSegment(slug, opts) {
    try {
      return toSegmentView(await get<BSegment>(`/${opts?.includeUnpublished ? "admin/segments" : "segments"}/${encodeURIComponent(slug)}`));
    } catch (e) {
      if (e instanceof ServiceError && e.code === "not_found") return null;
      throw e;
    }
  },
  async getSchedule(opts) {
    if (!opts?.includeUnpublished) return (await get<BSchedule[]>("/public/schedule")).map(toActivity);
    return (await get<(BSchedule & { status: string })[]>("/admin/schedule")).map((a) => ({ ...toActivity(a), published: a.status === "published" }));
  },

  /* notifications, announcements, favourites, certificates */
  async getNotifications() {
    type N = { id: string; type: string; title: string; message: string; priority: AppNotification["priority"]; actionUrl: string | null; read: boolean; createdAt: string };
    const KIND: Record<string, NotificationKind> = { registration: "segment", payment: "payment", ticket: "segment", team_invite: "team_invite", team: "team_invite", submission: "submission", schedule: "schedule", results: "results", certificate: "certificate", announcement: "announcement", evaluation: "submission" };
    const userId = useSessionStore.getState().session?.user.id ?? "";
    return (await get<{ items: N[] }>("/notifications?limit=100")).items.map((n): AppNotification => ({
      id: n.id, userId, kind: KIND[n.type] ?? "announcement", title: n.title, body: n.message, href: n.actionUrl ?? undefined, priority: n.priority, read: n.read, at: n.createdAt,
    }));
  },
  async markNotificationsRead(ids) {
    await post("/notifications/read-all", { ids });
  },
  async getAnnouncementsFor() {
    return (await get<BAnnouncement[]>("/announcements")).map(toAnnouncement);
  },
  async getFavorites() {
    return get<string[]>("/participants/me/favorites");
  },
  async toggleFavorite(_userId, activityId) {
    return post<string[]>(`/participants/me/favorites/${encodeURIComponent(activityId)}`);
  },
  getPaymentOptions: () => get<PaymentOptions>("/public/payment-options"),
  getMyPayments: async () => (await get<BPayment[]>("/payments/me")).map(toPayment),
  async submitPaymentEvidence(paymentId, evidence) {
    await post(`/payments/${paymentId}/evidence`, evidence);
  },
  getIntegrations: () => get<Integrations>("/admin/integrations"),
  getEventSettings: () => get<EventSettingsView>("/admin/event-settings"),
  updateEventSettings: (p) => patch<EventSettingsView>("/admin/event-settings", p),
  listPaymentAccounts: () => get<{ paymentRequired: boolean; accounts: PaymentAccount[] }>("/admin/payment-accounts"),
  savePaymentAccounts: (input) => put("/admin/payment-accounts", input),
  async getCertificates(participantId) {
    return (await get<BCertificate[]>("/certificates/me")).map((c) => toCertificate(c, participantId));
  },
  async getParticipantSegments(participantId) {
    // Check-in staff see the approved segments returned by the last verification, not the participant API.
    if (participantId !== useSessionStore.getState().session?.participant?.id) {
      const slugs = scannedSegments.get(participantId) ?? [];
      if (!slugs.length) return [];
      const all = await get<BSegment[]>("/segments");
      return all.filter((s) => slugs.includes(s.slug)).map((s): ParticipantSegment => ({
        ...toSegmentView(s), team: null, submission: null, schedule: [],
        registration: { id: "", participantId, segmentSlug: s.slug, status: "approved", at: "", rulesAcknowledged: false },
      }));
    }
    const [mine, all, sched, teams, subs] = await Promise.all([
      get<BSegmentReg[]>("/participants/me/segments"), get<BSegment[]>("/segments"), get<BSchedule[]>("/public/schedule"),
      get<{ teams: BTeam[] }>("/teams"), get<BMySubmission[]>("/submissions"),
    ]);
    const bySlug = new Map(all.map((s) => [s.slug, s]));
    const views = new Map(all.map((s) => [s.slug, toSegmentView(s)]));
    return mine
      .filter((sr) => sr.status !== "withdrawn" && sr.segment && bySlug.has(sr.segment.slug))
      .map((sr): ParticipantSegment => ({
        ...toSegmentView(bySlug.get(sr.segment!.slug)!),
        registration: toSegmentRegistration(sr, participantId),
        team: ((t) => (t ? toTeamView(t, views) : null))(teams.teams.find((t) => t.segment === sr.segment!.slug)),
        submission: ((r) => (r?.submission ? toSubmission(r.submission, r.segment) : null))(subs.find((r) => r.segment === sr.segment!.slug)),
        schedule: sched.filter((a) => a.segments.includes(sr.segment!.slug)).map(toActivity),
      }));
  },
  async registerForSegment(participantId, slug) {
    const sr = await post<{ _id: string; status: string; registeredAt: string; rulesAcknowledgedAt: string | null; payment: { amountMinorUnits: number } | null }>(`/segments/${encodeURIComponent(slug)}/register`);
    return { ...toSegmentRegistration({ id: sr._id, status: sr.status, registeredAt: sr.registeredAt, rulesAcknowledgedAt: sr.rulesAcknowledgedAt, segment: { slug } }, participantId), feeDue: (sr.payment?.amountMinorUnits ?? 0) / 100 };
  },
  withdrawFromSegment: (_pid, slug) => post(`/segments/${encodeURIComponent(slug)}/withdraw`).then(() => undefined),
  acknowledgeRules: (_pid, slug) => post(`/segments/${encodeURIComponent(slug)}/acknowledge-rules`).then(() => undefined),

  /* teams */
  async getTeamsForParticipant() {
    const [mine, segs] = await Promise.all([get<{ teams: BTeam[]; invitations: (BInvitation & { teamId: string; team: BTeam })[] }>("/teams"), segmentViews()]);
    return {
      teams: mine.teams.map((t) => toTeamView(t, segs)),
      invitations: mine.invitations.map((i) => ({ ...toInvitation(i, i.teamId), team: toTeamView(i.team, segs) })),
    };
  },
  async getTeam(id) {
    const [t, segs] = await Promise.all([get<BTeam>(`/teams/${id}`), segmentViews()]);
    return toTeamView(t, segs);
  },
  async previewTeamByCode(code) {
    const [t, segs] = await Promise.all([get<BTeam>(`/teams/preview?code=${encodeURIComponent(code.trim())}`), segmentViews()]);
    return toTeamView(t, segs);
  },
  async createTeam({ segmentSlug, name, description }) {
    const [t, segs] = await Promise.all([post<BTeam>("/teams", { segment: segmentSlug, name: name.trim(), description: description.trim() }), segmentViews()]);
    return toTeamView(t, segs);
  },
  async inviteTeamMember(teamId, query) {
    return toInvitation(await post<BInvitation>(`/teams/${teamId}/invitations`, { query: query.trim() }), teamId);
  },
  respondToInvitation: (id, accept) => post(`/teams/invitations/${id}/respond`, { accept }).then(() => undefined),
  async joinTeamByCode(code) {
    const [t, segs] = await Promise.all([post<BTeam>("/teams/join", { code: code.trim() }), segmentViews()]);
    return toTeamView(t, segs);
  },
  removeTeamMember: (teamId, pid) => del(`/teams/${teamId}/members/${pid}`).then(() => undefined),
  leaveTeam: (teamId) => post(`/teams/${teamId}/leave`).then(() => undefined),
  transferLeadership: (teamId, pid) => post(`/teams/${teamId}/transfer`, { participantId: pid }).then(() => undefined),
  renameTeam: (teamId, name) => patch(`/teams/${teamId}`, { name: name.trim() }).then(() => undefined),
  disbandTeam: (teamId) => post(`/teams/${teamId}/disband`).then(() => undefined),

  /* submissions */
  async getSubmissionForm(slug, opts) {
    const published = () => get<BForm | null>(`/submissions/forms/${encodeURIComponent(slug)}`);
    // Judges read the published form to render answers; only form editors may see drafts.
    const f = opts?.draft ? await get<BForm | null>(`/admin/forms/${encodeURIComponent(slug)}`).catch((e) => (e instanceof ServiceError && e.code === "forbidden" ? published() : Promise.reject(e))) : await published();
    return f && toForm(f);
  },
  async getSubmissionsForParticipant(participantId) {
    const [rows, segs] = await Promise.all([get<BMySubmission[]>("/submissions"), segmentViews()]);
    return rows.filter((r) => segs.has(r.segment)).map((r) => ({ ...mySubmission(r, participantId), segment: segs.get(r.segment)!, deadline: r.deadline, open: r.open }));
  },
  async getSubmission(id) {
    const [s, segs] = await Promise.all([get<BSubmission & { segmentId: string }>(`/submissions/${id}`), get<BSegment[]>("/segments")]);
    return toSubmission(s, segs.find((x) => x.id === s.segmentId)?.slug ?? "");
  },
  async saveSubmissionDraft({ segmentSlug, answers, title }) {
    return toSubmission(await post<BSubmission>("/submissions/draft", { segment: segmentSlug, answers, ...(title?.trim() ? { title: title.trim() } : {}) }), segmentSlug);
  },
  async submitProject(id) {
    const s = await post<BSubmission & { segmentId: string }>(`/submissions/${id}/submit`);
    const segs = await get<BSegment[]>("/segments");
    return toSubmission(s, segs.find((x) => x.id === s.segmentId)?.slug ?? "");
  },

  /* tickets */
  async getParticipantTicket(participantId) {
    const t = await get<BTicketMine | null>("/tickets/me");
    if (!t) {
      const [latest] = await get<BRegistration[]>("/registrations/me");
      return derivedTicket(latest ?? null, participantId);
    }
    return {
      id: t.id, participantId, passNo: t.ticketReference, credential: t.qrPayload?.startsWith(QR_PREFIX) ? t.qrPayload.slice(QR_PREFIX.length) : "",
      status: ticketStatus(t.status, t.checkIns), issuedAt: t.issuedAt, version: t.credentialVersion, revokedCredentials: [], history: toHistory(t.statusHistory),
    };
  },
  async listTickets() {
    const rows: BTicketAdmin[] = [];
    for (let page = 1; ; page++) {
      const { data, meta } = await call<BTicketAdmin[]>("GET", `/admin/tickets?page=${page}&pageSize=100&sort=-createdAt`);
      rows.push(...data);
      if (page >= (meta.totalPages ?? 1)) break;
    }
    return rows.map(adminTicket);
  },
  async setTicketStatus(id, status, reason) {
    const action = ({ valid: "reactivate", checked_in: "reactivate", suspended: "suspend", cancelled: "revoke" } as Partial<Record<TicketStatus, string>>)[status];
    if (!action) throw new ServiceError("validation", "That ticket state is set by the registration, not by hand.");
    await post(`/admin/tickets/${id}/${action}`, { reason: reason ?? "" });
  },
  async reissueTicket(id, reason) {
    await post(`/admin/tickets/${id}/reissue`, { reason: reason ?? "" });
    return adminTicket(await get<BTicketAdmin>(`/admin/tickets/${id}`));
  },

  /* check-in */
  async verifyTicket(input, checkpoint) {
    const r = await post<BVerify>("/check-ins/verify", { credential: input.trim(), checkpoint });
    if (!r.ticket || !r.participant) return { kind: "invalid", reason: r.message };
    scannedInput.set(r.ticket.id, input.trim());
    scannedSegments.set(r.participant.id, r.participant.segments ?? []);
    const participant = personToParticipant(r.participant);
    const ticket: Ticket = {
      id: r.ticket.id, participantId: r.participant.id, passNo: r.ticket.ticketReference, credential: "", status: ticketStatus(r.ticket.status), issuedAt: null,
      version: r.ticket.credentialVersion, revokedCredentials: [], history: [],
    };
    switch (r.result) {
      case "VALID": return { kind: "valid", ticket, participant };
      case "ALREADY_CHECKED_IN":
      case "ALREADY_COLLECTED":
        return { kind: "already", ticket, participant, previous: { id: "", ticketId: ticket.id, participantId: participant.id, checkpoint, at: r.previous?.at ?? "", by: r.previous?.by ?? "staff", location: r.checkpoint.name } };
      case "REGISTRATION_PENDING": return { kind: "pending", ticket, participant };
      case "INVALID_TICKET": return { kind: "invalid", reason: r.message };
      default: return { kind: "blocked", ticket, participant, reason: r.message };
    }
  },
  async checkInParticipant(ticketId, checkpoint) {
    const credential = scannedInput.get(ticketId);
    if (!credential) throw new ServiceError("validation", "Scan the ticket again before admitting.");
    const r = await post<{ checkIn: { id: string; at: string }; participant: BPerson }>("/check-ins/confirm", { credential, checkpoint, idempotencyKey: crypto.randomUUID() });
    return { id: r.checkIn.id, ticketId, participantId: r.participant.id, checkpoint, at: r.checkIn.at, by: useSessionStore.getState().session?.user.name ?? "", location: "" };
  },
  async listCheckIns() {
    type Row = { id: string; ticketId: string; participantId: string; name: string; ticketReference: string; checkpoint: string; location: string; at: string; by: string };
    return (await get<Row[]>("/check-ins/recent?limit=200")).map((r) => ({ ...toCheckIn(r, r.ticketId, r.participantId), name: r.name, passNo: r.ticketReference }));
  },
  async searchParticipants(query) {
    type Row = BPerson & { ticketReference: string | null; ticketStatus: string | null };
    if (query.trim().length < 2) return [];
    return (await get<Row[]>(`/check-ins/search?q=${encodeURIComponent(query.trim())}`)).map((r) => ({
      ...personToParticipant(r), passNo: r.ticketReference ?? "", ticketStatus: r.ticketStatus ? ticketStatus(r.ticketStatus) : "registration_pending",
    }));
  },

  /*
   * Reads for features whose backend ships in a later phase. Nothing of these kinds can exist yet,
   * so the honest answer is "none": screens show their normal empty state instead of an error.
   * Their write methods still reject with `unavailable`.
   */

  /* admin: dashboard */
  async getAdminAnalytics() {
    type A = Omit<AdminAnalytics, "registrationStatus" | "paymentStatus" | "submissionCompletion" | "bySegment"> & {
      registrationStatus: { name: string; count: number }[]; paymentStatus: { name: string; count: number }[]; bySegment: { slug: string; name: string; accent: string; count: number }[];
    };
    const a = await get<A>("/admin/analytics");
    // The UI's "approved" merges confirmed; drafts never reach the server's counts.
    const reg = new Map<RegistrationStatus, number>();
    for (const r of a.registrationStatus) {
      const k = registrationStatus({ registrationStatus: r.name, verificationStatus: "" });
      reg.set(k, (reg.get(k) ?? 0) + r.count);
    }
    return {
      ...a,
      bySegment: a.bySegment.map((s) => ({ ...s, accent: s.accent as Accent })),
      registrationStatus: [...reg].map(([name, count]) => ({ name, count })),
      paymentStatus: a.paymentStatus.map((p) => ({ name: PAYMENT[p.name] ?? "pending", count: p.count })),
      submissionCompletion: [],
    };
  },
  async listAuditLogs() {
    type Row = { id: string; at: string; actorId: string | null; actorName: string; actorRole: string; action: string; resourceType: string; resourceId: string | null; resourceRef: string | null; reason: string | null };
    return (await get<Row[]>("/admin/audit-logs?limit=200")).map((r): AuditLog => ({
      id: r.id, at: r.at, actorId: r.actorId ?? "system", actorName: r.actorName, role: ROLE[r.actorRole as BRole] ?? "admin", action: r.action, resource: r.resourceType,
      resourceRef: r.resourceRef ?? r.resourceId ?? "", reason: r.reason ?? undefined,
    }));
  },

  /* admin: registrations */
  async listRegistrations() {
    type Row = BRegistration & { participantCategory: string; participant: { id: string; fullName: string; studentId: string; department: string; batch: string }; account: { email: string }; segments: { slug: string }[] };
    // ponytail: the admin table filters client-side, so fetch every page (≈16 requests at 1,600). Move filters to the API if this grows.
    const rows: Row[] = [];
    for (let page = 1; ; page++) {
      const { data, meta } = await call<Row[]>("GET", `/admin/registrations?page=${page}&pageSize=100&sort=-createdAt`);
      rows.push(...data);
      if (page >= (meta.totalPages ?? 1)) break;
    }
    return rows.map((r): RegistrationRow => ({
      id: r._id, ref: r.registrationReference, participantId: r.participant.id, name: r.participant.fullName, studentId: r.participant.studentId, department: r.participant.department,
      batch: r.participant.batch, email: r.account.email ?? "", category: CATEGORY_TO_UI[r.participantCategory] ?? "Guest", segments: r.segments.map((s) => configSegments.find((c) => c.slug === s.slug)?.short ?? s.slug),
      createdAt: r.registeredAt ?? r.createdAt, status: registrationStatus(r), payment: PAYMENT[r.paymentStatus] ?? "pending", ticket: derivedTicketStatus(r), checkedIn: false,
    }));
  },
  async getParticipantDetail(participantId) {
    type Detail = {
      registration: BRegistration | null; participant: BParticipant; account: BUser | null; segments: (BSegmentReg & { _id: string })[]; notes?: { at: string; by: string; text: string }[];
      history: { _id: string; timestamp: string; actorId: string | null; actorName: string; actorRole: string; action: string; resourceType: string; reason: string | null }[];
    };
    const d = await get<Detail>(`/admin/participants/${participantId}`);
    const account = d.account;
    const participant = toParticipant(d.participant, {
      email: account?.email ?? "", emailVerified: !!account?.emailVerifiedAt, accountStatus: ACCOUNT[account?.accountStatus ?? ""] ?? "active",
      notes: (d.notes ?? []).map((n, i) => ({ id: `note-${i}`, ...n })),
    });
    const reg = d.registration;
    type SubRow = BSubmission & { segment: string };
    // Each list is scoped to what this staff member may see; one they can't read shows empty.
    const [[issued], teams, subs, [paid]] = await Promise.all([
      call<BTicketAdmin[]>("GET", `/admin/tickets?q=${encodeURIComponent(d.participant.participantReference)}&pageSize=1`).then((r) => r.data, () => []),
      Promise.all([allPages<BTeam>(`/admin/teams?participantId=${participantId}`), segmentViews()]).then(([rows, segs]) => rows.map((t) => toTeamView(t, segs)), () => []),
      allPages<SubRow>(`/admin/submissions?participantId=${participantId}`).then((rows) => rows.map((r) => toSubmission(r, r.segment)), () => []),
      reg ? call<BPayment[]>("GET", `/admin/payments?q=${encodeURIComponent(reg.registrationReference)}&pageSize=1`).then((r) => r.data, () => []) : Promise.resolve([] as BPayment[]),
    ]);
    const ticket = issued ? adminTicket(issued) : null;
    const out: ParticipantDetail = {
      participant,
      user: { id: account?._id ?? "", name: account?.name ?? participant.fullName, email: account?.email ?? "", role: "participant", participantId, segmentScopes: [] },
      registration: reg ? toRegistration(reg) : { id: "", participantId, ref: "", createdAt: participant.createdAt, status: "pending", history: [] },
      payment: paid ? toPayment(paid) : reg ? derivedPayment(reg) : derivedPayment({ _id: "", participantId, paymentStatus: "notRequired" } as BRegistration),
      ticket: ticket ?? derivedTicket(reg, participantId),
      checkIns: ticket?.checkIns ?? [],
      teams, submissions: subs,
      certificates: [], // phase 7
      segments: d.segments.map((s) => toSegmentRegistration({ ...s, id: s._id }, participantId)),
      activity: d.history.map((h) => ({ id: h._id, at: h.timestamp, actorId: h.actorId ?? "system", actorName: h.actorName, role: ROLE[h.actorRole as BRole] ?? "admin", action: h.action, resource: h.resourceType, resourceRef: reg?.registrationReference ?? "", reason: h.reason ?? undefined })),
    };
    return out;
  },
  async setRegistrationStatus(id, status, reason) {
    await post(`/admin/registrations/${id}/${actionPath(status)}`, reason ? { reason } : {});
  },
  /* admin: forms, teams & submissions */
  async saveFormDraft(slug, fields) {
    return toForm(await put<BForm>(`/admin/forms/${encodeURIComponent(slug)}`, { fields }));
  },
  async publishForm(slug) {
    return toForm(await post<BForm>(`/admin/forms/${encodeURIComponent(slug)}/publish`));
  },
  async listTeamsAdmin() {
    const [rows, segs] = await Promise.all([allPages<BTeam>("/admin/teams?sort=-createdAt"), segmentViews()]);
    return rows.map((t) => toTeamView(t, segs));
  },
  async setTeamStatus(id, status, reason) {
    if (status === "disbanded") throw new ServiceError("validation", "Only the team leader can disband a team.");
    await post(`/admin/teams/${id}/status`, { status: status === "correction_requested" ? "correctionRequested" : status, reason: reason ?? null });
  },
  /* admin: payments */
  async listPayments() {
    return (await allPages<BPayment>("/admin/payments?sort=-createdAt")).map((p) => ({ ...toPayment(p), name: p.participantName ?? "", registrationRef: p.registrationReference ?? "" }));
  },
  async setPaymentStatus(id, status, reason) {
    const action = PAY_ACTION[status];
    if (!action) throw new ServiceError("validation", "Payments can be verified, rejected, waived or refunded.");
    await post(`/admin/payments/${id}/${action}`, { reason: reason || null });
  },
  /* admin: participants */
  async setAccountStatus(participantId, status, reason) {
    if (status === "pending_verification") throw new ServiceError("validation", "Accounts can be suspended or reactivated.");
    await post(`/admin/participants/${participantId}/${status === "suspended" ? "suspend" : "reactivate"}`, { reason: reason ?? "" });
  },
  async addParticipantNote(participantId, text) {
    await post(`/admin/participants/${participantId}/notes`, { text });
  },
  async assignSegment(participantId, slug) {
    await post(`/admin/participants/${participantId}/segments`, { segment: slug });
  },
  /* admin: segments */
  async createSegment(input) {
    return toSegmentView(await post<BSegment>("/admin/segments", {
      slug: input.slug, name: input.name, shortName: input.short, category: input.category, accentColor: input.accent, description: input.description,
      workflow: input.workflow ?? "session", teamBased: input.teamBased ?? false, capacity: input.capacity ?? null,
    }));
  },
  async duplicateSegment(slug) {
    return toSegmentView(await post<BSegment>(`/admin/segments/${encodeURIComponent(slug)}/duplicate`));
  },
  async updateSegmentAdmin(slug, p, reason) {
    const w = (v: SegmentAdmin["registration"] | undefined) => v && ({ not_open: "notOpen", open: "open", closed: "closed" } as const)[v];
    const body = {
      published: p.published, archived: p.archived, registration: w(p.registration), submissions: w(p.submissions), capacity: p.capacity,
      registrationDeadline: p.registrationDeadline, submissionDeadline: p.submissionDeadline, externalUrl: p.externalUrl, workflow: p.workflow,
      teamBased: p.teamBased, teamMax: p.teamMax, venueIds: p.venueIds, coordinatorIds: p.coordinatorIds, judgeIds: p.judgeIds,
    };
    await patch(`/admin/segments/${encodeURIComponent(slug)}`, { patch: Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)), reason: reason || null });
  },
  /* admin: staff */
  async listStaff() {
    type Matrix = { roles: { role: Exclude<BRole, "participant">; label: string; scope: string; permissions: string[] }[] };
    const [staff, matrix] = await Promise.all([
      // The segment settings page lists staff for its pickers; people without staff.manage just see none.
      get<BStaff[]>("/admin/staff").catch(() => [] as BStaff[]),
      get<Matrix>("/admin/permissions").catch(() => ({ roles: [] }) as Matrix),
    ]);
    return {
      users: staff.map(toStaffUser),
      roles: matrix.roles.map((r) => ({
        id: STAFF_ROLE_ID[r.role], name: r.label, description: "", segmentScoped: r.scope === "segment", checkpointScoped: r.scope === "checkpoint",
        permissions: [...new Set(r.permissions.map((x) => PERM[x]).filter(Boolean))],
      })),
    };
  },
  async updateRolePermissions() {
    throw new ServiceError("validation", "Role permissions are fixed in the server configuration (server/config/permissions.ts), so they can't be granted from a browser. Give a person a different role instead.");
  },
  async assignStaff(userId, roleId, segmentScopes, checkpointScopes = []) {
    await post(`/admin/staff/${userId}/roles`, { role: roleFromId(roleId), segments: segmentScopes, checkpoints: checkpointScopes, replace: true });
  },
  async addStaff({ name, email, roleId, segmentScopes, checkpointScopes = [] }) {
    return toStaffUser(await post<BStaff>("/admin/staff/invite", { name, email, role: roleFromId(roleId), segments: segmentScopes, checkpoints: checkpointScopes }));
  },
  /* announcements, schedule, certificates (admin) */
  async listAnnouncements() {
    return (await get<BAnnouncement[]>("/admin/announcements")).map(toAnnouncement);
  },
  async saveAnnouncement(a) {
    const body = { title: a.title, message: a.message, priority: a.priority ?? "normal", audience: a.audience, segment: a.audience === "all" || a.audience === "volunteers" || a.audience === "staff" ? null : a.segmentSlug ?? null, pinned: !!a.pinned, expiresAt: a.expiresAt ?? null };
    const saved = a.id ? await patch<BAnnouncement>(`/admin/announcements/${a.id}`, body) : await post<BAnnouncement>("/admin/announcements", body);
    if (a.status === "published") await post(`/admin/announcements/${saved.id}/publish`, {});
    else if (a.status === "scheduled") await post(`/admin/announcements/${saved.id}/schedule`, { at: a.publishAt });
    else if (a.status === "draft" && saved.status === "scheduled") await post(`/admin/announcements/${saved.id}/unschedule`, {});
    return toAnnouncement(await get<BAnnouncement>(`/admin/announcements/${saved.id}`));
  },
  async setAnnouncementStatus(id, status) {
    const action = { published: "publish", archived: "archive", draft: "unschedule", scheduled: null }[status];
    if (!action) throw new ServiceError("validation", "Open the announcement and set a publish time to schedule it.");
    await post(`/admin/announcements/${id}/${action}`, {});
  },
  async audienceCount(audience, segmentSlug) {
    const q = new URLSearchParams({ audience, ...(segmentSlug ? { segment: segmentSlug } : {}) });
    return (await get<{ count: number }>(`/admin/announcements/audience-count?${q}`)).count;
  },
  async saveActivity(a) {
    await put(`/admin/schedule/${encodeURIComponent(a.id)}`, { title: a.title, description: a.description ?? "", localStartTime: a.start, localEndTime: a.end, category: a.category, venues: a.venues, segments: a.segments ?? [] });
  },
  async deleteActivity(id) {
    await del(`/admin/schedule/${encodeURIComponent(id)}`);
  },
  async setScheduleStatus(status) {
    await post("/admin/schedule/status", { status });
  },
  async listCertificatesAdmin() {
    return (await get<(BCertificate & { name: string })[]>("/admin/certificates")).map((c) => ({ ...toCertificate(c, c.participantId), name: c.name }));
  },
  async generateEligibleCertificates(category, segmentSlug) {
    return (await post<{ created: number }>("/admin/certificates/generate", { type: category, segment: segmentSlug ?? null })).created;
  },
  async setCertificateStatus(ids, status, reason) {
    if (status === "eligible") throw new ServiceError("validation", "Certificates can't go back to eligible. Revoke and generate again.");
    await post("/admin/certificates/status", { ids, status, reason: reason || null });
  },

  /* rubrics, judging, results */
  async getRubric(slug) {
    const path = encodeURIComponent(slug);
    // Judges read the published rubric of segments they are assigned in.
    const r = await get<BRubric | null>(`/admin/rubrics/${path}`).catch((e) => (e instanceof ServiceError && e.code === "forbidden" ? get<BRubric | null>(`/judge/rubrics/${path}`) : Promise.reject(e)));
    return r && toRubric(r);
  },
  async saveRubricDraft(slug, criteria) {
    return toRubric(await put<BRubric>(`/admin/rubrics/${encodeURIComponent(slug)}`, { criteria: criteria.map(fromCriterion) }));
  },
  async publishRubric(slug) {
    return toRubric(await post<BRubric>(`/admin/rubrics/${encodeURIComponent(slug)}/publish`));
  },
  async listJudges() {
    return (await get<{ userId: string; name: string; segments: string[]; assigned: number; completed: number }[]>("/admin/judges")).map((j) => ({ userId: j.userId, name: j.name, organization: "", segmentSlugs: j.segments, assigned: j.assigned, completed: j.completed }));
  },
  async assignJudges(submissionIds, judgeIds) {
    await post("/admin/judges/assignments", { submissionIds, judgeIds });
  },
  async getAssignedSubmissions() {
    const [rows, segs] = await Promise.all([get<BAssignment[]>("/judge/assignments"), segmentViews()]);
    return rows.map((a) => ({
      ...toSubmission({ ...a.submission, teamId: null, participantId: null, versions: [], statusHistory: [], submittedAt: a.submission.submittedAt }, a.segment),
      segment: segs.get(a.segment) ?? ({ slug: a.segment, name: a.segment, short: a.segment } as SegmentView),
      evaluation: a.evaluation && toEvaluation(a.evaluation), deadline: a.deadline,
    }));
  },
  async getEvaluation(judgeId, submissionId) {
    // Staff read every judge's evaluation; a judge falls back to their own queue.
    const all = await get<BEvaluation[]>(`/admin/evaluations?submissionId=${submissionId}`).catch(async (e) => {
      if (!(e instanceof ServiceError && (e.code === "forbidden" || e.code === "not_found"))) throw e;
      return (await get<BAssignment[]>("/judge/assignments")).flatMap((a) => (a.evaluation ? [a.evaluation] : []));
    });
    const e = all.find((x) => x.judgeId === judgeId && x.submissionId === submissionId);
    return e ? toEvaluation(e) : null;
  },
  async saveEvaluationDraft(input) {
    return toEvaluation(await post<BEvaluation>("/judge/evaluations", evalBody(input)));
  },
  async submitEvaluation(input) {
    return toEvaluation(await post<BEvaluation>("/judge/evaluations/submit", evalBody(input)));
  },
  async requestEvaluationCorrection(id, reason) {
    await post(`/admin/evaluations/${id}/reopen`, { reason });
  },
  async getResults(slug) {
    type BRow = { submissionId: string; title: string; ownerName: string; judgeScores: { judgeId: string; judgeName: string; total: number | null }[]; aggregate: number | null; rank: number | null; tied: boolean; award: string | null; complete: boolean };
    type BSet = { status: ResultSet["status"]; aggregation: ResultSet["aggregation"]; tieRule: ResultSet["tieRule"]; awards: Record<string, string>; adjustments: ResultSet["adjustments"]; feedbackReleased: boolean; approvedAt: string | null; publishedAt: string | null };
    const [r, rubric] = await Promise.all([get<{ set: BSet; rows: BRow[] }>(`/admin/results/${encodeURIComponent(slug)}`), implemented.getRubric!(slug).catch(() => null)]);
    return {
      set: { segmentSlug: slug, status: r.set.status, aggregation: r.set.aggregation, tieRule: r.set.tieRule, awards: r.set.awards, adjustments: r.set.adjustments, feedbackReleased: r.set.feedbackReleased, approvedAt: r.set.approvedAt ?? undefined, publishedAt: r.set.publishedAt ?? undefined },
      rows: r.rows.map((x): Result => ({ ...x, segmentSlug: slug, award: x.award ?? undefined })),
      rubric,
    };
  },
  async updateResultSet(slug, p) {
    await patch(`/admin/results/${encodeURIComponent(slug)}`, p);
  },
  async adjustScore(slug, submissionId, delta, reason) {
    await post(`/admin/results/${encodeURIComponent(slug)}/adjust`, { submissionId, delta, reason });
  },
  async setResultStatus(slug, status, reason) {
    await post(`/admin/results/${encodeURIComponent(slug)}/status`, { status, reason: reason || null });
  },
  async getParticipantResults() {
    type Mine = { segment: string; submissionId: string; published: boolean; result: { aggregateScore: number | null; rank: number | null; tied: boolean; award: string | null; title: string; ownerName: string } | null; feedback: { judge: string; rubricVersion: number; scores: BEvaluation["scores"]; generalFeedback: string }[] };
    const [mine, subs, segs] = await Promise.all([get<Mine[]>("/results/me"), get<BMySubmission[]>("/submissions"), segmentViews()]);
    return mine.flatMap((m) => {
      const row = subs.find((s) => s.submission?.id === m.submissionId);
      const seg = segs.get(m.segment);
      if (!row?.submission || !seg) return [];
      return [{
        segment: seg, submission: toSubmission(row.submission, m.segment), published: m.published,
        result: m.result && { submissionId: m.submissionId, segmentSlug: m.segment, title: m.result.title, ownerName: m.result.ownerName, judgeScores: [], aggregate: m.result.aggregateScore, rank: m.result.rank, tied: m.result.tied, award: m.result.award ?? undefined, complete: true },
        feedback: m.feedback.map((f, i) => toEvaluation({ id: `${m.submissionId}-fb-${i}`, judgeId: f.judge, submissionId: m.submissionId, rubricVersion: f.rubricVersion, scores: f.scores, generalFeedback: f.generalFeedback, status: "submitted", updatedAt: "" })),
      }];
    });
  },
  async flagTeam(id, reason) {
    await post(`/admin/teams/${id}/flag`, { reason });
  },
  async listSubmissionsAdmin() {
    type Row = BSubmission & { segment: string; segmentName: string; ownerName: string };
    type Judged = Row & { judges: { id: string; name: string }[]; evaluated: number };
    return (await allPages<Judged>("/admin/submissions?sort=-updatedAt")).map((r): SubmissionRow => ({ ...toSubmission(r, r.segment), segmentName: r.segmentName, ownerName: r.ownerName, judges: r.judges.map(({ id, name }) => ({ id, name })), evaluated: r.evaluated }));
  },
  async setSubmissionStatus(id, status, reason) {
    const api = SUB_STATUS_API[status];
    if (!api) throw new ServiceError("validation", "That status is set by the participants or by judging, not by hand.");
    await post(`/admin/submissions/${id}/status`, { status: api, reason: reason ?? null });
  },
  addSubmissionNote: (id, text) => post(`/admin/submissions/${id}/notes`, { text }).then(() => undefined),

  async setRegistrationStatusBulk(ids, status, reason) {
    const out = await post<{ succeeded: number; failed: number; results: { ok: boolean; error?: { message: string } }[] }>("/admin/registrations/bulk-action", { ids, action: actionName(status), ...(reason ? { reason } : {}) });
    if (out.failed) {
      const first = out.results.find((r) => !r.ok)?.error?.message ?? "";
      throw new ServiceError("conflict", `${out.succeeded} updated, ${out.failed} not updated. ${first}`);
    }
  },
};

function actionName(status: RegistrationStatus) {
  const m: Partial<Record<RegistrationStatus, string>> = { approved: "approve", rejected: "reject", correction_requested: "requestCorrection", cancelled: "cancel" };
  const a = m[status];
  if (!a) throw new ServiceError("validation", "A registration can't be moved back to pending; request a correction instead.");
  return a;
}
const actionPath = (s: RegistrationStatus) => ({ approve: "approve", reject: "reject", requestCorrection: "request-correction", cancel: "cancel" })[actionName(s)]!;

const LATER: Record<string, string> = {};

/** Every EventService method: implemented ones call the API, the rest fail with an explicit "not connected yet". */
export const httpService = new Proxy(implemented, {
  get(target, prop: string) {
    if (prop in target) return target[prop as keyof EventService];
    if (prop === "switchDemoUser" || prop === "simulateApproval") return notYet("Demo-only tools");
    return notYet(LATER[prop] ?? "This admin feature");
  },
}) as EventService;
