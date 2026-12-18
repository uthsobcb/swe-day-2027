"use client";

/**
 * DEMO implementation of EventService over the in-browser store.
 * Simulates latency and failures. Nothing here is real authentication, payment, check-in or issuance.
 */
import type {
  AppNotification, AuditLog, CheckIn, DemoDB, Evaluation, Participant, Result, ResultSet, SegmentAdmin, Submission, Team, TicketStatus, User,
} from "@/types/platform";
import type { EventService, ParticipantSegment, Session, SegmentView, TeamView } from "./contracts";
import { mutateDb, useDemoStore } from "@/stores/demo-store";
import { segments as publicSegments } from "@/config/segments";
import { checkpoints, PLANNED_CAPACITY, SAMPLE_FEE_BDT, DEMO_VERIFICATION_CODE } from "@/config/demo";
import { defaultWorkflow } from "@/config/workflows";
import { aggregate, evaluationScore, rankItems, rawTotal, round1 } from "@/lib/platform-utils";

import { ServiceError } from "./errors";
import { event as eventConfig } from "@/config/event";
export { ServiceError };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();
const st = () => useDemoStore.getState();
const db = () => st().db;
const pad = (n: number, w = 4) => String(n).padStart(w, "0");
const rand = (n = 8) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");

async function run<T>(fn: () => T, mutation = false): Promise<T> {
  const { settings } = st();
  await sleep(settings.latencyMs * (mutation ? 1.4 : 1));
  if (settings.offline) throw new ServiceError("network", "Network unavailable (simulated). Nothing was saved.");
  if (mutation && settings.failNext) {
    useDemoStore.setState((s) => ({ settings: { ...s.settings, failNext: false } }));
    throw new ServiceError("simulated", "The server rejected this request (simulated failure). Please try again.");
  }
  return fn();
}
const mutate = <T,>(fn: (d: DemoDB) => T) =>
  run(() => {
    let out!: T;
    mutateDb((d) => (out = fn(d)));
    return out;
  }, true);

function must<T>(v: T | undefined | null, what: string): T {
  if (v == null) throw new ServiceError("not_found", `${what} not found`);
  return v;
}

const currentUser = (d: DemoDB) => d.users.find((u) => u.id === st().session.userId) ?? null;
function audit(d: DemoDB, action: string, resource: string, resourceRef: string, extra: Partial<AuditLog> = {}) {
  const u = currentUser(d);
  d.counters.audit = (d.counters.audit ?? 0) + 1;
  d.auditLogs.unshift({ id: `log-${d.counters.audit}`, at: now(), actorId: u?.id ?? "system", actorName: u?.name ?? "System", role: u?.role ?? "admin", action, resource, resourceRef, ...extra });
}
function notify(d: DemoDB, userId: string, n: Omit<AppNotification, "id" | "userId" | "read" | "at" | "priority"> & { priority?: AppNotification["priority"] }) {
  d.counters.notification = (d.counters.notification ?? 0) + 1;
  d.notifications.unshift({ id: `n-${d.counters.notification}`, userId, read: false, at: now(), ...n, priority: n.priority ?? "normal" });
}
const userOf = (d: DemoDB, participantId: string) => d.participants.find((p) => p.id === participantId)?.userId;

/* ───────── segments ───────── */
function segmentViews(d: DemoDB): SegmentView[] {
  const base = [
    ...publicSegments.map((s) => ({ slug: s.slug, name: s.name, short: s.short, category: s.category, accent: s.accent, accent2: s.accent2, description: s.description, custom: false })),
    ...d.customSegments.map((s) => ({ ...s, custom: true })),
  ];
  return base.flatMap((s) => {
    const admin = d.segmentAdmin.find((a) => a.slug === s.slug);
    return admin ? [{ ...s, admin }] : [];
  });
}
const segmentView = (d: DemoDB, slug: string) => segmentViews(d).find((s) => s.slug === slug) ?? null;

/* ───────── tickets ───────── */
function deriveTicket(d: DemoDB, participantId: string) {
  const t = d.tickets.find((x) => x.participantId === participantId)!;
  const reg = d.registrations.find((x) => x.participantId === participantId)!;
  const pay = d.payments.find((x) => x.participantId === participantId)!;
  if (t.status === "suspended" || t.status === "checked_in") return;
  let next: TicketStatus;
  if (reg.status === "cancelled" || reg.status === "rejected") next = "cancelled";
  else if (reg.status === "pending") next = "registration_pending";
  else if (reg.status === "correction_requested") next = "verification_pending";
  else if (pay.status === "verified" || pay.status === "waived") next = "valid";
  else next = "payment_pending";
  if (next !== t.status) {
    t.history.push({ at: now(), by: currentUser(d)?.name ?? "system", from: t.status, to: next });
    if (next === "valid" && !t.issuedAt) t.issuedAt = now();
    t.status = next;
    if (next === "valid") notify(d, userOf(d, participantId)!, { kind: "payment", title: "Your e-ticket is ready (demo)", body: "Your registration is confirmed. Open your ticket.", href: "/portal/ticket", priority: "important" });
  }
}

/* ───────── teams ───────── */
function teamView(d: DemoDB, t: Team): TeamView {
  const name = (pid: string) => d.participants.find((p) => p.id === pid);
  return {
    ...t,
    members: d.teamMembers.filter((m) => m.teamId === t.id).map((m) => ({ ...m, name: name(m.participantId)?.fullName ?? "Unknown", ref: name(m.participantId)?.ref ?? "" })),
    invitations: d.invitations.filter((i) => i.teamId === t.id && i.status === "pending").map((i) => ({ ...i, name: name(i.participantId)?.fullName ?? "Unknown" })),
    segment: segmentView(d, t.segmentSlug)!,
    submission: d.submissions.find((s) => s.teamId === t.id) ?? null,
  };
}
const activeTeams = (d: DemoDB) => d.teams.filter((t) => t.status !== "disbanded");
const teamOf = (d: DemoDB, participantId: string, slug: string) =>
  activeTeams(d).find((t) => t.segmentSlug === slug && d.teamMembers.some((m) => m.teamId === t.id && m.participantId === participantId)) ?? null;

function assertTeamEditable(d: DemoDB, t: Team) {
  const admin = d.segmentAdmin.find((a) => a.slug === t.segmentSlug);
  if (t.status === "locked") throw new ServiceError("forbidden", "This team is locked after the deadline.");
  if (admin?.submissions === "closed") throw new ServiceError("forbidden", "Team changes are closed for this segment.");
}

/* ───────── submissions ───────── */
const ownerName = (d: DemoDB, s: Submission) =>
  s.teamId ? d.teams.find((t) => t.id === s.teamId)?.name ?? "Team" : d.participants.find((p) => p.id === s.participantId)?.fullName ?? "Participant";
function submissionFor(d: DemoDB, participantId: string, slug: string) {
  const team = teamOf(d, participantId, slug);
  return d.submissions.find((s) => s.segmentSlug === slug && (team ? s.teamId === team.id : s.participantId === participantId)) ?? null;
}

/* ───────── results ───────── */
function computeResults(d: DemoDB, slug: string): { set: ResultSet; rows: Result[] } {
  const set = d.resultSets.find((r) => r.segmentSlug === slug) ?? { segmentSlug: slug, status: "draft", aggregation: "weighted_mean", tieRule: "shared_rank", awards: {}, adjustments: [], feedbackReleased: false } as ResultSet;
  const rubric = d.rubrics.find((r) => r.segmentSlug === slug);
  const subs = d.submissions.filter((s) => s.segmentSlug === slug && ["submitted", "resubmitted", "under_review", "accepted", "evaluated"].includes(s.status));
  const topCrit = rubric ? [...rubric.criteria].sort((a, b) => b.weight - a.weight)[0] : undefined;
  const rows = subs.map((s) => {
    const asg = d.assignments.filter((a) => a.submissionId === s.id);
    const evs = d.evaluations.filter((e) => e.submissionId === s.id && e.status === "submitted");
    const judgeScores = asg.map((a) => {
      const ev = evs.find((e) => e.judgeId === a.judgeId);
      return { judgeId: a.judgeId, judgeName: d.users.find((u) => u.id === a.judgeId)?.name ?? "Judge", total: ev && rubric ? round1(evaluationScore(ev, rubric)) : null };
    });
    const base = rubric ? aggregate(evs.map((e) => ({ weighted: evaluationScore(e, rubric), raw: rawTotal(e) })), set.aggregation) : null;
    const delta = set.adjustments.filter((a) => a.submissionId === s.id).reduce((x, a) => x + a.delta, 0);
    const tiebreak = topCrit && evs.length ? evs.reduce((x, e) => x + (e.scores[topCrit.id] ?? 0), 0) / evs.length : 0;
    return { submissionId: s.id, segmentSlug: slug, title: s.title, ownerName: ownerName(d, s), judgeScores, score: base == null ? null : round1(base + delta), tiebreak, award: set.awards[s.id], complete: asg.length > 0 && asg.every((a) => evs.some((e) => e.judgeId === a.judgeId)) };
  });
  const ranked = rankItems(rows, set.tieRule).map(({ score, ...r }) => ({ ...r, tiebreak: undefined, aggregate: score }));
  return { set, rows: ranked };
}

/* ───────── session ───────── */
function sessionFor(d: DemoDB, user: User): Session {
  const role = d.staffRoles.find((r) => r.id === user.staffRoleId);
  return { user, participant: d.participants.find((p) => p.id === user.participantId) ?? null, permissions: role?.permissions ?? [] };
}

const SUBMITTABLE = new Set(["not_started", "draft", "changes_requested", "submitted", "resubmitted"]);

export const mockService: EventService = {
  /* ── auth ── */
  getSession: () => run(() => {
    const u = currentUser(db());
    return u ? sessionFor(db(), u) : null;
  }),
  switchDemoUser: (userId) => run(() => {
    const u = must(db().users.find((x) => x.id === userId), "Demo user");
    useDemoStore.setState({ session: { userId } });
    return sessionFor(db(), u);
  }),
  login: (email, password) => run(() => {
    if (!password) throw new ServiceError("validation", "Enter your password.");
    const u = db().users.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
    if (!u) throw new ServiceError("not_found", "No demo account uses that email. Try one from the demo account switcher.");
    useDemoStore.setState({ session: { userId: u.id } });
    return sessionFor(db(), u);
  }),
  logout: () => run(() => void useDemoStore.setState({ session: { userId: null } })),
  registerParticipant: (input) => mutate((d) => {
    if (d.participants.some((p) => p.email.toLowerCase() === input.email.toLowerCase())) throw new ServiceError("conflict", "An account with this email already exists. Log in instead.");
    const n = (d.counters.participant = (d.counters.participant ?? 0) + 1);
    const id = `p-${pad(n)}`, userId = `u-${id}`, t = now();
    d.users.push({ id: userId, name: input.fullName, email: input.email, role: "participant", participantId: id, segmentScopes: [] });
    const participant: Participant = {
      id, userId, ref: `SWE27-R-${pad(n)}`, fullName: input.fullName, studentId: input.studentId, email: input.email, phone: input.phone, department: input.department,
      university: input.university, batch: input.batch, category: input.category, tshirt: input.tshirt, dietary: input.dietary, accessibility: input.accessibility,
      emailVerified: false, accountStatus: "pending_verification", createdAt: t, notes: [],
    };
    d.participants.push(participant);
    const registration = { id: `reg-${pad(n)}`, participantId: id, ref: participant.ref, createdAt: t, status: "pending" as const, history: [{ at: t, by: "participant", to: "pending" }] };
    d.registrations.push(registration);
    d.payments.push({ id: `pay-${pad(n)}`, ref: `SWE27-PAY-${pad(n)}`, registrationId: registration.id, participantId: id, method: input.payment?.method ?? "Not selected", expected: SAMPLE_FEE_BDT, received: 0, transactionRef: input.payment?.transactionId ?? "—", status: "pending", history: [{ at: t, by: "system", to: "pending" }] });
    const ticket = { id: `tkt-${pad(n)}`, participantId: id, passNo: `SWE27-P-${pad(n)}`, credential: `DEMO-${rand(8)}`, status: "registration_pending" as const, issuedAt: null, version: 1, revokedCredentials: [], history: [{ at: t, by: "system", to: "registration_pending" }] };
    d.tickets.push(ticket);
    (input.segments.length ? input.segments : eventConfig.registration.fees?.freeSegments ?? []).forEach((slug) => d.segmentRegistrations.push({ id: `sr-${rand(6)}`, participantId: id, segmentSlug: slug, status: "pending_approval", at: t, rulesAcknowledged: false }));
    notify(d, userId, { kind: "announcement", title: "Welcome to SWE-DAY 2027!", body: "Your account is created. Verify your email to continue (demo).", href: "/portal", priority: "important" });
    audit(d, "registration.create", "Registration", participant.ref, { next: "pending" });
    useDemoStore.setState({ session: { userId } });
    return { participant, registration, ticket, signedIn: true };
  }),
  resendVerification: () => run(() => undefined),
  getPaymentOptions: () => run(() => ({ paymentRequired: true, currency: "BDT", accounts: (db().paymentAccounts ?? []).filter((a) => a.active) })),
  getMyPayments: () => run(() => db().payments.filter((x) => x.participantId === db().participants.find((p) => p.userId === st().session.userId)?.id).map((p) => ({ ...p, purpose: "Registration fee" }))),
  submitPaymentEvidence: (paymentId, e) => mutate((d) => {
    const pay = must(d.payments.find((x) => x.id === paymentId), "Payment");
    if (pay.status !== "pending" && pay.status !== "rejected") throw new ServiceError("conflict", `This payment is already ${pay.status}.`);
    if (!(d.paymentAccounts ?? []).some((a) => a.active && a.provider.toLowerCase() === e.method.toLowerCase())) throw new ServiceError("validation", "Choose one of the listed payment methods.");
    pay.history.push({ at: now(), by: "participant", from: pay.status, to: "pending", reason: "Payment details submitted (demo)" });
    Object.assign(pay, { method: e.method, transactionRef: e.transactionId.toUpperCase(), status: "pending", rejectionReason: undefined });
  }),
  getEventSettings: () => run(() => { throw new ServiceError("validation", "Event settings are edited on the live backend, not in the demo."); }),
  updateEventSettings: () => run(() => { throw new ServiceError("validation", "Event settings are edited on the live backend, not in the demo."); }),
  getIntegrations: () => run(() => ({ database: false, email: false, googleSignIn: false, onlinePayments: false, fileUploads: false, certificates: false })),
  listPaymentAccounts: () => run(() => ({ paymentRequired: true, accounts: db().paymentAccounts ?? [] })),
  savePaymentAccounts: ({ accounts }) => mutate((d) => {
    d.paymentAccounts = accounts;
  }),
  verifyEmail: (code) => mutate((d) => {
    if (code.trim() !== DEMO_VERIFICATION_CODE) throw new ServiceError("validation", `Incorrect code. In this demo the code is ${DEMO_VERIFICATION_CODE}.`);
    const p = must(d.participants.find((x) => x.userId === st().session.userId), "Participant");
    p.emailVerified = true;
    p.accountStatus = "active";
  }),
  simulateApproval: (participantId) => mutate((d) => {
    const reg = must(d.registrations.find((r) => r.participantId === participantId), "Registration");
    const pay = must(d.payments.find((r) => r.participantId === participantId), "Payment");
    reg.history.push({ at: now(), by: "Demo simulation", from: reg.status, to: "approved" });
    reg.status = "approved";
    pay.history.push({ at: now(), by: "Demo simulation", from: pay.status, to: "verified" });
    pay.status = "verified";
    pay.received = pay.expected;
    pay.method = "Demo payment";
    pay.transactionRef = `DEMO-TXN-${rand(6)}`;
    const p = d.participants.find((x) => x.id === participantId)!;
    p.emailVerified = true;
    p.accountStatus = "active";
    d.segmentRegistrations.filter((s) => s.participantId === participantId && s.status === "pending_approval").forEach((s) => (s.status = "registered"));
    deriveTicket(d, participantId);
  }),
  requestPasswordReset: () => run(() => undefined),
  resetPassword: (_t, password) => run(() => {
    if (password.length < 8) throw new ServiceError("validation", "Use at least 8 characters.");
  }),
  changePassword: (current, next) => run(() => {
    if (!current) throw new ServiceError("validation", "Enter your current password.");
    if (next.length < 8) throw new ServiceError("validation", "Use at least 8 characters.");
  }, true),

  /* ── participant ── */
  getParticipant: (id) => run(() => must(db().participants.find((p) => p.id === id), "Participant")),
  updateParticipant: (id, patch) => mutate((d) => {
    const p = must(d.participants.find((x) => x.id === id), "Participant");
    const locked = ["studentId", "ref", "email", "university"] as const;
    if (locked.some((k) => k in patch && patch[k] !== p[k]) && currentUser(d)?.participantId === id) throw new ServiceError("forbidden", "Verified fields can only be changed by organizers.");
    const prev = JSON.stringify(Object.fromEntries(Object.keys(patch).map((k) => [k, p[k as keyof Participant]])));
    Object.assign(p, patch);
    if (currentUser(d)?.participantId !== id) audit(d, "participant.update", "Participant", p.ref, { prev, next: JSON.stringify(patch) });
    d.users.find((u) => u.id === p.userId)!.name = p.fullName;
    return p;
  }),
  getParticipantTicket: (pid) => run(() => must(db().tickets.find((t) => t.participantId === pid), "Ticket")),
  getParticipantSegments: (pid) => run(() => {
    const d = db();
    return d.segmentRegistrations
      .filter((r) => r.participantId === pid && r.status !== "withdrawn")
      .flatMap((registration): ParticipantSegment[] => {
        const seg = segmentView(d, registration.segmentSlug);
        if (!seg) return [];
        const t = teamOf(d, pid, seg.slug);
        return [{ ...seg, registration, team: t ? { ...t, members: teamView(d, t).members } : null, submission: submissionFor(d, pid, seg.slug), schedule: d.schedule.filter((e) => e.published && e.segments?.includes(seg.slug)) }];
      });
  }),
  registerForSegment: (pid, slug) => mutate((d) => {
    const admin = must(d.segmentAdmin.find((a) => a.slug === slug), "Segment");
    if (admin.registration !== "open") throw new ServiceError("forbidden", "Registration for this segment is not open.");
    const count = d.segmentRegistrations.filter((s) => s.segmentSlug === slug && s.status !== "withdrawn").length;
    if (admin.capacity != null && count >= admin.capacity) throw new ServiceError("conflict", "This segment is full.");
    const existing = d.segmentRegistrations.find((s) => s.participantId === pid && s.segmentSlug === slug);
    if (existing && existing.status !== "withdrawn") throw new ServiceError("conflict", "You're already registered for this segment.");
    const sr = existing ?? { id: `sr-${rand(6)}`, participantId: pid, segmentSlug: slug, status: "pending_approval" as const, at: now(), rulesAcknowledged: false };
    sr.status = "pending_approval";
    if (!existing) d.segmentRegistrations.push(sr);
    return { ...sr, feeDue: 0 }; // ponytail: the demo doesn't charge segment add-ons
  }),
  withdrawFromSegment: (pid, slug) => mutate((d) => {
    const sr = must(d.segmentRegistrations.find((s) => s.participantId === pid && s.segmentSlug === slug), "Segment registration");
    if (teamOf(d, pid, slug)) throw new ServiceError("conflict", "Leave your team before withdrawing.");
    sr.status = "withdrawn";
  }),
  acknowledgeRules: (pid, slug) => mutate((d) => {
    must(d.segmentRegistrations.find((s) => s.participantId === pid && s.segmentSlug === slug), "Segment registration").rulesAcknowledged = true;
  }),
  getNotifications: (userId) => run(() => db().notifications.filter((n) => n.userId === userId).sort((a, b) => b.at.localeCompare(a.at))),
  markNotificationsRead: (ids) => mutate((d) => d.notifications.forEach((n) => ids.includes(n.id) && (n.read = true))),
  getAnnouncementsFor: (userId) => run(() => {
    const d = db();
    const u = must(d.users.find((x) => x.id === userId), "User");
    const mySegs = new Set(d.segmentRegistrations.filter((s) => s.participantId === u.participantId && s.status !== "withdrawn").map((s) => s.segmentSlug));
    const leads = activeTeams(d).some((t) => t.leaderId === u.participantId);
    return d.announcements
      .filter((a) => a.status === "published" && (!a.expiresAt || a.expiresAt > now()))
      .filter((a) =>
        a.audience === "all" ? true
        : a.audience === "segment" ? (a.segmentSlug ? mySegs.has(a.segmentSlug) || u.segmentScopes.includes(a.segmentSlug) : false)
        : a.audience === "team_leaders" ? leads
        : a.audience === "judges" ? u.role === "judge"
        : a.audience === "volunteers" ? u.role === "volunteer"
        : u.role === "admin" || u.role === "super_admin" || u.role === "coordinator")
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || (b.publishAt ?? "").localeCompare(a.publishAt ?? ""));
  }),
  getFavorites: (userId) => run(() => db().favorites[userId] ?? []),
  toggleFavorite: (userId, id) => mutate((d) => {
    const cur = new Set(d.favorites[userId] ?? []);
    if (cur.has(id)) cur.delete(id);
    else cur.add(id);
    return (d.favorites[userId] = [...cur]);
  }),
  getParticipantResults: (pid) => run(() => {
    const d = db();
    const subs = d.segmentRegistrations.filter((r) => r.participantId === pid).flatMap((r) => submissionFor(d, pid, r.segmentSlug) ?? []);
    return subs.map((submission) => {
      const { set, rows } = computeResults(d, submission.segmentSlug);
      const published = set.status === "published";
      return {
        segment: segmentView(d, submission.segmentSlug)!,
        submission,
        published,
        result: published ? rows.find((x) => x.submissionId === submission.id) ?? null : null,
        feedback: published && set.feedbackReleased ? d.evaluations.filter((e) => e.submissionId === submission.id && e.status === "submitted") : [],
      };
    });
  }),
  getCertificates: (pid) => run(() => db().certificates.filter((c) => c.participantId === pid)),

  /* ── segments & schedule ── */
  getSegments: (opts) => run(() => segmentViews(db()).filter((s) => opts?.includeUnpublished || (s.admin.published && !s.admin.archived))),
  getSegment: (slug) => run(() => segmentView(db(), slug)),
  getSchedule: (opts) => run(() => db().schedule.filter((e) => opts?.includeUnpublished || e.published)),

  /* ── teams ── */
  getTeamsForParticipant: (pid) => run(() => {
    const d = db();
    const teams = activeTeams(d).filter((t) => d.teamMembers.some((m) => m.teamId === t.id && m.participantId === pid)).map((t) => teamView(d, t));
    const invitations = d.invitations.filter((i) => i.participantId === pid && i.status === "pending").map((i) => ({ ...i, team: teamView(d, d.teams.find((t) => t.id === i.teamId)!) }));
    return { teams, invitations };
  }),
  getTeam: (id) => run(() => teamView(db(), must(db().teams.find((t) => t.id === id), "Team"))),
  previewTeamByCode: (code) => run(() => {
    const t = activeTeams(db()).find((x) => x.code.toUpperCase() === code.trim().toUpperCase());
    if (!t) throw new ServiceError("not_found", "No team uses that invitation code.");
    return teamView(db(), t);
  }),
  createTeam: ({ segmentSlug, name, description, leaderId }) => mutate((d) => {
    const admin = must(d.segmentAdmin.find((a) => a.slug === segmentSlug), "Segment");
    if (!admin.teamBased) throw new ServiceError("validation", "This segment is not team-based.");
    if (!d.segmentRegistrations.some((s) => s.participantId === leaderId && s.segmentSlug === segmentSlug && s.status !== "withdrawn")) throw new ServiceError("forbidden", "Register for this segment before creating a team.");
    if (teamOf(d, leaderId, segmentSlug)) throw new ServiceError("conflict", "You're already in a team for this segment.");
    if (activeTeams(d).some((t) => t.segmentSlug === segmentSlug && t.name.toLowerCase() === name.trim().toLowerCase())) throw new ServiceError("conflict", "That team name is taken in this segment.");
    const n = (d.counters.team = (d.counters.team ?? 0) + 1);
    const team: Team = { id: `team-${pad(n, 3)}`, ref: `SWE27-T-${pad(n, 3)}`, name: name.trim(), segmentSlug, description, leaderId, code: `JOIN-${rand(6)}`, status: "forming", createdAt: now(), history: [{ at: now(), by: "participant", to: "forming" }] };
    d.teams.push(team);
    d.teamMembers.push({ teamId: team.id, participantId: leaderId, role: "leader", joinedAt: now() });
    const leaderUser = d.users.find((u) => u.participantId === leaderId);
    if (leaderUser?.role === "participant") leaderUser.role = "team_leader";
    return teamView(d, team);
  }),
  inviteTeamMember: (teamId, query) => mutate((d) => {
    const t = must(d.teams.find((x) => x.id === teamId), "Team");
    assertTeamEditable(d, t);
    const q = query.trim().toLowerCase();
    const p = d.participants.find((x) => x.email.toLowerCase() === q || x.ref.toLowerCase() === q);
    if (!p) throw new ServiceError("not_found", "No participant with that email or registration reference.");
    if (d.teamMembers.some((m) => m.teamId === teamId && m.participantId === p.id)) throw new ServiceError("conflict", `${p.fullName} is already in this team.`);
    if (teamOf(d, p.id, t.segmentSlug)) throw new ServiceError("conflict", `${p.fullName} is already in another team for this segment.`);
    if (d.invitations.some((i) => i.teamId === teamId && i.participantId === p.id && i.status === "pending")) throw new ServiceError("conflict", "An invitation is already pending.");
    const max = d.segmentAdmin.find((a) => a.slug === t.segmentSlug)?.teamMax;
    const size = d.teamMembers.filter((m) => m.teamId === teamId).length + d.invitations.filter((i) => i.teamId === teamId && i.status === "pending").length;
    if (max != null && size >= max) throw new ServiceError("conflict", `Teams in this segment are limited to ${max} members.`);
    const inv = { id: `inv-${rand(6)}`, teamId, participantId: p.id, invitedBy: t.leaderId, status: "pending" as const, at: now() };
    d.invitations.push(inv);
    notify(d, p.userId, { kind: "team_invite", title: `Team invitation: ${t.name}`, body: `You've been invited to join ${t.name}.`, href: "/portal/teams", priority: "important" });
    return inv;
  }),
  respondToInvitation: (id, accept) => mutate((d) => {
    const inv = must(d.invitations.find((i) => i.id === id), "Invitation");
    const t = must(d.teams.find((x) => x.id === inv.teamId), "Team");
    if (accept) {
      assertTeamEditable(d, t);
      if (teamOf(d, inv.participantId, t.segmentSlug)) throw new ServiceError("conflict", "You're already in a team for this segment.");
      if (!d.segmentRegistrations.some((s) => s.participantId === inv.participantId && s.segmentSlug === t.segmentSlug && s.status !== "withdrawn"))
        d.segmentRegistrations.push({ id: `sr-${rand(6)}`, participantId: inv.participantId, segmentSlug: t.segmentSlug, status: "registered", at: now(), rulesAcknowledged: false });
      d.teamMembers.push({ teamId: t.id, participantId: inv.participantId, role: "member", joinedAt: now() });
    }
    inv.status = accept ? "accepted" : "declined";
    const leader = d.participants.find((p) => p.id === t.leaderId);
    const who = d.participants.find((p) => p.id === inv.participantId)?.fullName;
    if (leader) notify(d, leader.userId, { kind: "team_invite", title: `${who} ${accept ? "joined" : "declined"} ${t.name}`, body: accept ? "Your team just grew." : "The invitation was declined.", href: "/portal/teams" });
  }),
  joinTeamByCode: (code, pid) => mutate((d) => {
    const t = activeTeams(d).find((x) => x.code.toUpperCase() === code.trim().toUpperCase());
    if (!t) throw new ServiceError("not_found", "No team uses that invitation code.");
    assertTeamEditable(d, t);
    if (teamOf(d, pid, t.segmentSlug)) throw new ServiceError("conflict", "You're already in a team for this segment.");
    const max = d.segmentAdmin.find((a) => a.slug === t.segmentSlug)?.teamMax;
    if (max != null && d.teamMembers.filter((m) => m.teamId === t.id).length >= max) throw new ServiceError("conflict", "This team is full.");
    if (!d.segmentRegistrations.some((s) => s.participantId === pid && s.segmentSlug === t.segmentSlug && s.status !== "withdrawn"))
      d.segmentRegistrations.push({ id: `sr-${rand(6)}`, participantId: pid, segmentSlug: t.segmentSlug, status: "registered", at: now(), rulesAcknowledged: false });
    d.teamMembers.push({ teamId: t.id, participantId: pid, role: "member", joinedAt: now() });
    d.invitations.filter((i) => i.teamId === t.id && i.participantId === pid && i.status === "pending").forEach((i) => (i.status = "accepted"));
    return teamView(d, t);
  }),
  removeTeamMember: (teamId, pid) => mutate((d) => {
    const t = must(d.teams.find((x) => x.id === teamId), "Team");
    assertTeamEditable(d, t);
    if (pid === t.leaderId) throw new ServiceError("validation", "Transfer leadership before removing the leader.");
    d.teamMembers = d.teamMembers.filter((m) => !(m.teamId === teamId && m.participantId === pid));
    d.invitations.filter((i) => i.teamId === teamId && i.participantId === pid && i.status === "pending").forEach((i) => (i.status = "revoked"));
    t.history.push({ at: now(), by: "leader", to: "member_removed", reason: d.participants.find((p) => p.id === pid)?.fullName });
  }),
  leaveTeam: (teamId, pid) => mutate((d) => {
    const t = must(d.teams.find((x) => x.id === teamId), "Team");
    assertTeamEditable(d, t);
    if (pid === t.leaderId) throw new ServiceError("validation", "Leaders must transfer leadership or disband the team.");
    d.teamMembers = d.teamMembers.filter((m) => !(m.teamId === teamId && m.participantId === pid));
  }),
  transferLeadership: (teamId, pid) => mutate((d) => {
    const t = must(d.teams.find((x) => x.id === teamId), "Team");
    if (!d.teamMembers.some((m) => m.teamId === teamId && m.participantId === pid)) throw new ServiceError("validation", "New leader must be a team member.");
    d.teamMembers.forEach((m) => m.teamId === teamId && (m.role = m.participantId === pid ? "leader" : "member"));
    t.history.push({ at: now(), by: "leader", from: t.leaderId, to: pid, reason: "leadership transferred" });
    t.leaderId = pid;
  }),
  renameTeam: (teamId, name) => mutate((d) => {
    const t = must(d.teams.find((x) => x.id === teamId), "Team");
    assertTeamEditable(d, t);
    if (!name.trim()) throw new ServiceError("validation", "Team name can't be empty.");
    t.name = name.trim();
  }),
  disbandTeam: (teamId) => mutate((d) => {
    const t = must(d.teams.find((x) => x.id === teamId), "Team");
    assertTeamEditable(d, t);
    if (d.submissions.some((s) => s.teamId === teamId && !["draft", "not_started"].includes(s.status))) throw new ServiceError("conflict", "Teams with a submitted project can't be disbanded. Contact organizers.");
    t.status = "disbanded";
    d.teamMembers = d.teamMembers.filter((m) => m.teamId !== teamId);
    d.invitations.filter((i) => i.teamId === teamId && i.status === "pending").forEach((i) => (i.status = "revoked"));
  }),

  /* ── submissions ── */
  getSubmissionForm: (slug, opts) => run(() => {
    const f = db().forms.find((x) => x.segmentSlug === slug);
    if (!f) return null;
    if (opts?.draft || f.status === "published") return f;
    const last = f.publishedVersions.at(-1);
    return last ? { ...f, fields: last.fields, version: last.version, status: "published" as const } : null;
  }),
  getSubmissionsForParticipant: (pid) => run(() => {
    const d = db();
    return d.segmentRegistrations
      .filter((r) => r.participantId === pid && r.status !== "withdrawn" && d.forms.some((f) => f.segmentSlug === r.segmentSlug))
      .map((r) => {
        const seg = segmentView(d, r.segmentSlug)!;
        const team = teamOf(d, pid, r.segmentSlug);
        const sub: Submission = submissionFor(d, pid, r.segmentSlug) ?? {
          id: `new:${r.segmentSlug}`, ref: "—", segmentSlug: r.segmentSlug, formVersion: 0, ownerType: team ? "team" : "individual", teamId: team?.id, participantId: team ? undefined : pid,
          title: "", answers: {}, status: "not_started", createdAt: r.at, updatedAt: r.at, versions: [], history: [], internalNotes: [],
        };
        const open = seg.admin.submissions === "open" && (!seg.admin.submissionDeadline || seg.admin.submissionDeadline > now());
        return { ...sub, status: !open && ["not_started", "draft"].includes(sub.status) && seg.admin.submissions === "closed" ? "closed" : sub.status, segment: seg, deadline: seg.admin.submissionDeadline, open };
      });
  }),
  getSubmission: (id) => run(() => must(db().submissions.find((s) => s.id === id), "Submission")),
  saveSubmissionDraft: ({ segmentSlug, participantId, answers, title }) => mutate((d) => {
    const admin = must(d.segmentAdmin.find((a) => a.slug === segmentSlug), "Segment");
    if (admin.submissions !== "open") throw new ServiceError("forbidden", "Submissions are not open for this segment.");
    const team = teamOf(d, participantId, segmentSlug);
    if (admin.teamBased && !team) throw new ServiceError("forbidden", "Join or create a team first. Team submissions are shared by all members.");
    let s = submissionFor(d, participantId, segmentSlug);
    const form = d.forms.find((f) => f.segmentSlug === segmentSlug);
    const t = now();
    if (!s) {
      const n = (d.counters.submission = (d.counters.submission ?? 0) + 1);
      s = { id: `sub-${pad(n, 3)}`, ref: `SWE27-S-${pad(n, 3)}`, segmentSlug, formVersion: form?.version ?? 1, ownerType: team ? "team" : "individual", teamId: team?.id, participantId: team ? undefined : participantId, title: "", answers: {}, status: "draft", createdAt: t, updatedAt: t, versions: [], history: [{ at: t, by: participantId, to: "draft" }], internalNotes: [] };
      d.submissions.push(s);
    }
    if (!SUBMITTABLE.has(s.status)) throw new ServiceError("forbidden", "This submission is locked while it's under review.");
    s.answers = answers;
    s.title = title ?? String(answers.project_name ?? s.title ?? "Untitled");
    s.updatedAt = t;
    // ponytail: consecutive drafts collapse into one version; only submissions start a new one
    const last = s.versions.at(-1);
    if (last?.kind === "draft") Object.assign(last, { savedAt: t, by: participantId, answers });
    else s.versions.push({ version: s.versions.length + 1, kind: "draft", savedAt: t, by: participantId, answers });
    if (s.status === "not_started") s.status = "draft";
    return s;
  }),
  submitProject: (id, pid) => mutate((d) => {
    const s = must(d.submissions.find((x) => x.id === id), "Submission");
    const admin = d.segmentAdmin.find((a) => a.slug === s.segmentSlug)!;
    if (admin.submissions !== "open" || (admin.submissionDeadline && admin.submissionDeadline < now())) throw new ServiceError("forbidden", "The submission window is closed.");
    if (!SUBMITTABLE.has(s.status)) throw new ServiceError("forbidden", "This submission can't be changed right now.");
    const form = d.forms.find((f) => f.segmentSlug === s.segmentSlug);
    const missing = (form?.fields ?? []).filter((f) => f.required && !["heading", "instructions"].includes(f.type)).filter((f) => {
      if (f.showIf && String(s.answers[f.showIf.fieldId] ?? "") !== f.showIf.equals) return false;
      const v = s.answers[f.id];
      return v == null || v === "" || v === false || (Array.isArray(v) && v.length === 0);
    });
    if (missing.length) throw new ServiceError("validation", `Missing required: ${missing.map((m) => m.label).join(", ")}`);
    const prev = s.status;
    s.status = prev === "submitted" || prev === "resubmitted" || prev === "changes_requested" ? "resubmitted" : "submitted";
    s.submittedAt = now();
    s.updatedAt = now();
    s.versions.push({ version: s.versions.length + 1, kind: "submitted", savedAt: now(), by: pid, answers: s.answers });
    s.history.push({ at: now(), by: d.participants.find((p) => p.id === pid)?.fullName ?? pid, from: prev, to: s.status });
    const members = s.teamId ? d.teamMembers.filter((m) => m.teamId === s.teamId).map((m) => m.participantId) : [pid];
    members.forEach((m) => notify(d, userOf(d, m)!, { kind: "submission", title: `Submitted: ${s.title}`, body: `Reference ${s.ref}. We'll let you know when review starts.`, href: "/portal/submissions" }));
    return s;
  }),

  /* ── admin: people ── */
  getAdminAnalytics: () => run(() => {
    const d = db();
    const count = <T,>(arr: T[], key: (x: T) => string) => Object.entries(arr.reduce<Record<string, number>>((m, x) => ((m[key(x)] = (m[key(x)] ?? 0) + 1), m), {})).map(([name, c]) => ({ name, count: c }));
    const byDay = count(d.registrations, (r) => r.createdAt.slice(0, 10)).sort((a, b) => a.name.localeCompare(b.name));
    let cum = 0;
    const segs = segmentViews(d);
    const confirmed = d.registrations.filter((r) => r.status === "approved").length;
    return {
      totals: {
        registrations: d.registrations.length,
        confirmed,
        pending: d.registrations.filter((r) => r.status === "pending" || r.status === "correction_requested").length,
        paymentsVerified: d.payments.filter((p) => p.status === "verified" || p.status === "waived").length,
        paymentsPending: d.payments.filter((p) => p.status === "pending").length,
        ticketsIssued: d.tickets.filter((t) => t.status === "valid" || t.status === "checked_in").length,
        checkedIn: new Set(d.checkIns.filter((c) => c.checkpoint === "main").map((c) => c.participantId)).size,
        activeTeams: activeTeams(d).length,
        submissions: d.submissions.filter((s) => !["draft", "not_started"].includes(s.status)).length,
        pendingEvaluations: d.assignments.filter((a) => !d.evaluations.some((e) => e.submissionId === a.submissionId && e.judgeId === a.judgeId && e.status === "submitted")).length,
        capacityRemaining: Math.max(0, PLANNED_CAPACITY - confirmed),
      },
      growth: byDay.map((x) => ({ date: x.name, count: x.count, cumulative: (cum += x.count) })),
      byDepartment: count(d.participants, (p) => p.department).sort((a, b) => b.count - a.count),
      byBatch: count(d.participants.filter((p) => p.batch !== "—"), (p) => p.batch).sort((a, b) => a.name.localeCompare(b.name)),
      bySegment: segs.map((s) => ({ slug: s.slug, name: s.short, accent: s.accent, count: d.segmentRegistrations.filter((r) => r.segmentSlug === s.slug && r.status !== "withdrawn").length })),
      registrationStatus: count(d.registrations, (r) => r.status) as never,
      paymentStatus: count(d.payments, (p) => p.status) as never,
      submissionCompletion: segs.filter((s) => d.forms.some((f) => f.segmentSlug === s.slug)).map((s) => {
        const subs = d.submissions.filter((x) => x.segmentSlug === s.slug);
        return { slug: s.slug, name: s.short, submitted: subs.filter((x) => !["draft", "not_started"].includes(x.status)).length, draft: subs.filter((x) => x.status === "draft").length };
      }),
      checkInsByHour: count(d.checkIns.filter((c) => c.checkpoint === "main"), (c) => new Date(c.at).toLocaleTimeString("en-GB", { hour: "2-digit", timeZone: "Asia/Dhaka" }) + ":00").sort((a, b) => a.name.localeCompare(b.name)).map((x) => ({ hour: x.name, count: x.count })),
    };
  }),
  listRegistrations: () => run(() => {
    const d = db();
    const segs = new Map(segmentViews(d).map((s) => [s.slug, s.short]));
    return d.registrations.map((r) => {
      const p = d.participants.find((x) => x.id === r.participantId)!;
      return {
        id: r.id, ref: r.ref, participantId: p.id, name: p.fullName, studentId: p.studentId, department: p.department, batch: p.batch, email: p.email, category: p.category,
        segments: d.segmentRegistrations.filter((s) => s.participantId === p.id && s.status !== "withdrawn").map((s) => segs.get(s.segmentSlug) ?? s.segmentSlug),
        createdAt: r.createdAt, status: r.status, payment: d.payments.find((x) => x.participantId === p.id)!.status, ticket: d.tickets.find((x) => x.participantId === p.id)!.status,
        checkedIn: d.checkIns.some((c) => c.participantId === p.id && c.checkpoint === "main"),
      };
    });
  }),
  getParticipantDetail: (pid) => run(() => {
    const d = db();
    const participant = must(d.participants.find((p) => p.id === pid), "Participant");
    return {
      participant,
      user: d.users.find((u) => u.id === participant.userId)!,
      registration: d.registrations.find((r) => r.participantId === pid)!,
      payment: d.payments.find((r) => r.participantId === pid)!,
      ticket: d.tickets.find((r) => r.participantId === pid)!,
      checkIns: d.checkIns.filter((c) => c.participantId === pid),
      segments: d.segmentRegistrations.filter((s) => s.participantId === pid),
      teams: activeTeams(d).filter((t) => d.teamMembers.some((m) => m.teamId === t.id && m.participantId === pid)).map((t) => teamView(d, t)),
      submissions: d.segmentRegistrations.filter((s) => s.participantId === pid).flatMap((s) => submissionFor(d, pid, s.segmentSlug) ?? []),
      certificates: d.certificates.filter((c) => c.participantId === pid),
      activity: d.auditLogs.filter((l) => [participant.ref, `SWE27-P-${participant.ref.slice(-4)}`, `SWE27-PAY-${participant.ref.slice(-4)}`].includes(l.resourceRef)),
    };
  }),
  setRegistrationStatus: (id, status, reason) => mutate((d) => {
    const r = must(d.registrations.find((x) => x.id === id), "Registration");
    r.history.push({ at: now(), by: currentUser(d)?.name ?? "admin", from: r.status, to: status, reason });
    audit(d, `registration.${status}`, "Registration", r.ref, { prev: r.status, next: status, reason });
    r.status = status;
    if (status === "cancelled" || status === "rejected") {
      const t = d.tickets.find((x) => x.participantId === r.participantId)!;
      if (t.status === "suspended" || t.status === "checked_in") t.status = "valid"; // allow derive to cancel
    }
    deriveTicket(d, r.participantId);
    const uid = userOf(d, r.participantId)!;
    notify(d, uid, { kind: "payment", title: `Registration ${status.replace("_", " ")}`, body: reason ?? "Your registration status was updated.", href: "/portal", priority: status === "approved" ? "normal" : "important" });
  }),
  setRegistrationStatusBulk: (ids, status, reason) => mutate((d) => {
    for (const id of ids) {
      const r = d.registrations.find((x) => x.id === id);
      if (!r || r.status === status) continue;
      r.history.push({ at: now(), by: currentUser(d)?.name ?? "admin", from: r.status, to: status, reason });
      audit(d, `registration.${status}`, "Registration", r.ref, { prev: r.status, next: status, reason: reason ?? "Bulk action" });
      r.status = status;
      deriveTicket(d, r.participantId);
    }
  }),
  setPaymentStatus: (id, status, reason) => mutate((d) => {
    const p = must(d.payments.find((x) => x.id === id), "Payment");
    p.history.push({ at: now(), by: currentUser(d)?.name ?? "admin", from: p.status, to: status, reason });
    audit(d, `payment.${status}`, "Payment", p.ref, { prev: p.status, next: status, reason });
    p.status = status;
    if (status === "verified") p.received = p.expected;
    if (status === "waived") p.expected = 0;
    deriveTicket(d, p.participantId);
  }),
  listPayments: () => run(() => db().payments.map((p) => ({ ...p, name: db().participants.find((x) => x.id === p.participantId)!.fullName, registrationRef: db().registrations.find((r) => r.id === p.registrationId)!.ref }))),
  assignSegment: (pid, slug) => mutate((d) => {
    const ex = d.segmentRegistrations.find((s) => s.participantId === pid && s.segmentSlug === slug);
    if (ex && ex.status !== "withdrawn") throw new ServiceError("conflict", "Already assigned to this segment.");
    if (ex) ex.status = "approved";
    else d.segmentRegistrations.push({ id: `sr-${rand(6)}`, participantId: pid, segmentSlug: slug, status: "approved", at: now(), rulesAcknowledged: false });
    audit(d, "segment.assign", "Participant", d.participants.find((p) => p.id === pid)!.ref, { next: slug });
  }),
  addParticipantNote: (pid, text) => mutate((d) => {
    const p = must(d.participants.find((x) => x.id === pid), "Participant");
    p.notes.unshift({ id: `note-${rand(5)}`, at: now(), by: currentUser(d)?.name ?? "admin", text });
    audit(d, "participant.note", "Participant", p.ref);
  }),
  setAccountStatus: (pid, status, reason) => mutate((d) => {
    const p = must(d.participants.find((x) => x.id === pid), "Participant");
    audit(d, `account.${status}`, "Participant", p.ref, { prev: p.accountStatus, next: status, reason });
    p.accountStatus = status;
  }),

  /* ── tickets & check-in ── */
  listTickets: () => run(() => {
    const d = db();
    return d.tickets.map((t) => {
      const p = d.participants.find((x) => x.id === t.participantId)!;
      return { ...t, name: p.fullName, category: p.category, checkIns: d.checkIns.filter((c) => c.ticketId === t.id) };
    });
  }),
  setTicketStatus: (id, status, reason) => mutate((d) => {
    const t = must(d.tickets.find((x) => x.id === id), "Ticket");
    t.history.push({ at: now(), by: currentUser(d)?.name ?? "admin", from: t.status, to: status, reason });
    audit(d, `ticket.${status}`, "Ticket", t.passNo, { prev: t.status, next: status, reason });
    t.status = status;
    if (status === "valid") deriveTicket(d, t.participantId);
  }),
  reissueTicket: (id, reason) => mutate((d) => {
    const t = must(d.tickets.find((x) => x.id === id), "Ticket");
    t.revokedCredentials.push(t.credential);
    const old = t.credential;
    t.credential = `DEMO-${rand(8)}`;
    t.version += 1;
    t.issuedAt = now();
    t.history.push({ at: now(), by: currentUser(d)?.name ?? "admin", to: `reissued v${t.version}`, reason: `${reason ?? "Reissued"} — previous credential ${old} invalidated` });
    audit(d, "ticket.reissue", "Ticket", t.passNo, { prev: old, next: t.credential, reason });
    notify(d, userOf(d, t.participantId)!, { kind: "payment", title: "Your ticket was reissued", body: "Your previous QR code no longer works. Use the new ticket in your portal.", href: "/portal/ticket", priority: "important" });
    return t;
  }),
  verifyTicket: (input, checkpoint) => run(() => {
    const d = db();
    const raw = input.trim().toUpperCase().replace(/^SWE27:/, "");
    const revoked = d.tickets.find((t) => t.revokedCredentials.includes(raw));
    if (revoked) {
      const participant = d.participants.find((p) => p.id === revoked.participantId)!;
      return { kind: "blocked" as const, ticket: revoked, participant, reason: "This QR code was replaced when the ticket was reissued. Ask the participant to open their current ticket." };
    }
    const ticket = d.tickets.find((t) => t.credential === raw || t.passNo === raw) ?? d.tickets.find((t) => d.participants.find((p) => p.id === t.participantId)?.ref === raw);
    if (!ticket) return { kind: "invalid" as const, reason: "No ticket matches this code." };
    const participant = d.participants.find((p) => p.id === ticket.participantId)!;
    if (ticket.status === "suspended") return { kind: "blocked" as const, ticket, participant, reason: "Ticket suspended by organizers." };
    if (ticket.status === "cancelled") return { kind: "blocked" as const, ticket, participant, reason: "Registration cancelled. Ticket revoked." };
    if (!["valid", "checked_in"].includes(ticket.status)) return { kind: "pending" as const, ticket, participant };
    const previous = d.checkIns.find((c) => c.ticketId === ticket.id && c.checkpoint === checkpoint);
    if (previous) return { kind: "already" as const, ticket, participant, previous };
    const cp = checkpoints.find((c) => c.id === checkpoint)!;
    if (cp.requires === "segment") {
      const competitive = d.segmentRegistrations.some((s) => s.participantId === participant.id && ["approved", "registered"].includes(s.status) && ["ai-hackathon", "capture-the-flag", "bug-hunting"].includes(s.segmentSlug));
      if (!competitive) return { kind: "blocked" as const, ticket, participant, reason: "Not registered for a competition in this venue." };
    }
    return { kind: "valid" as const, ticket, participant };
  }),
  checkInParticipant: (ticketId, checkpoint) => mutate((d) => {
    const t = must(d.tickets.find((x) => x.id === ticketId), "Ticket");
    if (!["valid", "checked_in"].includes(t.status)) throw new ServiceError("forbidden", "This ticket can't be admitted.");
    if (d.checkIns.some((c) => c.ticketId === ticketId && c.checkpoint === checkpoint)) throw new ServiceError("conflict", "Already checked in at this checkpoint.");
    const cp = checkpoints.find((c) => c.id === checkpoint)!;
    const ci: CheckIn = { id: `ci-${rand(6)}`, ticketId, participantId: t.participantId, checkpoint, at: now(), by: currentUser(d)?.name ?? "Volunteer", location: cp.location };
    d.checkIns.push(ci);
    if (checkpoint === "main") {
      t.history.push({ at: now(), by: ci.by, from: t.status, to: "checked_in" });
      t.status = "checked_in";
    }
    audit(d, `checkin.${checkpoint}`, "Ticket", t.passNo, { next: cp.label });
    return ci;
  }),
  listCheckIns: () => run(() => {
    const d = db();
    return d.checkIns.map((c) => ({ ...c, name: d.participants.find((p) => p.id === c.participantId)?.fullName ?? "", passNo: d.tickets.find((t) => t.id === c.ticketId)?.passNo ?? "" })).sort((a, b) => b.at.localeCompare(a.at));
  }),
  searchParticipants: (q) => run(() => {
    const d = db();
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    return d.participants
      .filter((p) => [p.fullName, p.ref, p.studentId, p.email].some((v) => v.toLowerCase().includes(s)))
      .slice(0, 12)
      .map((p) => {
        const t = d.tickets.find((x) => x.participantId === p.id)!;
        return { ...p, passNo: t.passNo, ticketStatus: t.status };
      });
  }),

  /* ── segments, forms, rubrics ── */
  updateSegmentAdmin: (slug, patch, reason) => mutate((d) => {
    const a = must(d.segmentAdmin.find((x) => x.slug === slug), "Segment");
    const prev = JSON.stringify(Object.fromEntries(Object.keys(patch).map((k) => [k, a[k as keyof SegmentAdmin]])));
    Object.assign(a, patch);
    audit(d, "segment.update", "Segment", slug, { prev, next: JSON.stringify(patch), reason });
  }),
  createSegment: (input) => mutate((d) => {
    const slug = input.slug.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (!slug) throw new ServiceError("validation", "Enter a slug.");
    if (segmentViews(d).some((s) => s.slug === slug)) throw new ServiceError("conflict", "A segment with this slug already exists.");
    d.customSegments.push({ slug, name: input.name, short: input.short || input.name, category: input.category, accent: input.accent, description: input.description });
    d.segmentAdmin.push({
      slug, published: false, archived: false, registration: "not_open", submissions: "not_open", capacity: input.capacity ?? null, registrationDeadline: null, submissionDeadline: null,
      coordinatorIds: [], judgeIds: [], venueIds: [], workflow: input.workflow ?? "project", teamBased: input.teamBased ?? false, teamMax: null, externalUrl: null,
    });
    d.forms.push({ id: `form-${rand(5)}`, segmentSlug: slug, version: 1, status: "draft", fields: [], updatedAt: now(), publishedVersions: [] });
    audit(d, "segment.create", "Segment", slug, { next: "draft" });
    return segmentView(d, slug)!;
  }),
  duplicateSegment: (slug) => mutate((d) => {
    const src = must(segmentView(d, slug), "Segment");
    let copy = `${slug}-copy`;
    for (let i = 2; segmentViews(d).some((s) => s.slug === copy); i++) copy = `${slug}-copy-${i}`;
    d.customSegments.push({ slug: copy, name: `${src.name} (copy)`, short: src.short, category: src.category, accent: src.accent, description: src.description });
    d.segmentAdmin.push({ ...structuredClone(src.admin), slug: copy, published: false, registration: "not_open", submissions: "not_open" });
    const f = d.forms.find((x) => x.segmentSlug === slug);
    d.forms.push({ id: `form-${rand(5)}`, segmentSlug: copy, version: 1, status: "draft", fields: structuredClone(f?.fields ?? []), updatedAt: now(), publishedVersions: [] });
    const r = d.rubrics.find((x) => x.segmentSlug === slug);
    if (r) d.rubrics.push({ ...structuredClone(r), id: `rubric-${rand(5)}`, segmentSlug: copy, status: "draft", version: 1 });
    audit(d, "segment.duplicate", "Segment", copy, { prev: slug });
    return segmentView(d, copy)!;
  }),
  saveFormDraft: (slug, fields) => mutate((d) => {
    let f = d.forms.find((x) => x.segmentSlug === slug);
    if (!f) d.forms.push((f = { id: `form-${rand(5)}`, segmentSlug: slug, version: 1, status: "draft", fields: [], updatedAt: now(), publishedVersions: [] }));
    if (f.status === "published") {
      f.version += 1;
      f.status = "draft";
    }
    f.fields = fields;
    f.updatedAt = now();
    return f;
  }),
  publishForm: (slug) => mutate((d) => {
    const f = must(d.forms.find((x) => x.segmentSlug === slug), "Form");
    if (!f.fields.some((x) => !["heading", "instructions"].includes(x.type))) throw new ServiceError("validation", "Add at least one input field before publishing.");
    f.status = "published";
    f.publishedVersions.push({ version: f.version, publishedAt: now(), fields: structuredClone(f.fields) });
    audit(d, "form.publish", "SubmissionForm", `${slug} v${f.version}`, { next: "published" });
    return f;
  }),
  getRubric: (slug) => run(() => db().rubrics.find((r) => r.segmentSlug === slug) ?? null),
  saveRubricDraft: (slug, criteria) => mutate((d) => {
    let r = d.rubrics.find((x) => x.segmentSlug === slug);
    if (!r) d.rubrics.push((r = { id: `rubric-${rand(5)}`, segmentSlug: slug, version: 1, status: "draft", criteria: [], updatedAt: now() }));
    if (r.status === "published") {
      r.version += 1;
      r.status = "draft";
    }
    r.criteria = criteria;
    r.updatedAt = now();
    return r;
  }),
  publishRubric: (slug) => mutate((d) => {
    const r = must(d.rubrics.find((x) => x.segmentSlug === slug), "Rubric");
    const w = r.criteria.reduce((s, c) => s + c.weight, 0);
    if (!r.criteria.length) throw new ServiceError("validation", "Add at least one criterion.");
    if (Math.round(w) !== 100) throw new ServiceError("validation", `Weights must add up to 100% (currently ${w}%).`);
    r.status = "published";
    audit(d, "rubric.publish", "Rubric", `${slug} v${r.version}`, { next: "published" });
    return r;
  }),

  /* ── teams & submissions admin ── */
  listTeamsAdmin: () => run(() => activeTeams(db()).map((t) => teamView(db(), t))),
  setTeamStatus: (id, status, reason) => mutate((d) => {
    const t = must(d.teams.find((x) => x.id === id), "Team");
    t.history.push({ at: now(), by: currentUser(d)?.name ?? "admin", from: t.status, to: status, reason });
    audit(d, `team.${status}`, "Team", t.ref, { prev: t.status, next: status, reason });
    t.status = status;
    d.teamMembers.filter((m) => m.teamId === id).forEach((m) => notify(d, userOf(d, m.participantId)!, { kind: "segment", title: `Team ${t.name}: ${status.replace("_", " ")}`, body: reason ?? "Your team's status changed.", href: "/portal/teams" }));
  }),
  flagTeam: (id, reason) => mutate((d) => {
    const t = must(d.teams.find((x) => x.id === id), "Team");
    t.flagged = reason;
    audit(d, "team.flag", "Team", t.ref, { reason });
  }),
  listSubmissionsAdmin: () => run(() => {
    const d = db();
    return d.submissions.map((s) => {
      const asg = d.assignments.filter((a) => a.submissionId === s.id);
      return {
        ...s,
        segmentName: segmentView(d, s.segmentSlug)?.short ?? s.segmentSlug,
        ownerName: ownerName(d, s),
        judges: asg.map((a) => ({ id: a.judgeId, name: d.users.find((u) => u.id === a.judgeId)?.name ?? "" })),
        evaluated: asg.filter((a) => d.evaluations.some((e) => e.submissionId === s.id && e.judgeId === a.judgeId && e.status === "submitted")).length,
      };
    });
  }),
  setSubmissionStatus: (id, status, reason) => mutate((d) => {
    const s = must(d.submissions.find((x) => x.id === id), "Submission");
    s.history.push({ at: now(), by: currentUser(d)?.name ?? "admin", from: s.status, to: status, reason });
    audit(d, `submission.${status}`, "Submission", s.ref, { prev: s.status, next: status, reason });
    s.status = status;
    const members = s.teamId ? d.teamMembers.filter((m) => m.teamId === s.teamId).map((m) => m.participantId) : [s.participantId!];
    members.forEach((m) => notify(d, userOf(d, m)!, { kind: "submission", title: `${s.title}: ${status.replace("_", " ")}`, body: reason ?? "Your submission status changed.", href: "/portal/submissions", priority: status === "changes_requested" ? "important" : "normal" }));
  }),
  addSubmissionNote: (id, text) => mutate((d) => {
    must(d.submissions.find((x) => x.id === id), "Submission").internalNotes.unshift({ id: `note-${rand(5)}`, at: now(), by: currentUser(d)?.name ?? "admin", text });
  }),
  assignJudges: (subIds, judgeIds) => mutate((d) => {
    let added = 0;
    for (const sid of subIds)
      for (const jid of judgeIds)
        if (!d.assignments.some((a) => a.submissionId === sid && a.judgeId === jid)) {
          d.assignments.push({ id: `asg-${rand(6)}`, judgeId: jid, submissionId: sid, assignedAt: now() });
          added++;
          const s = d.submissions.find((x) => x.id === sid)!;
          if (s.status === "submitted" || s.status === "resubmitted") s.status = "under_review";
        }
    audit(d, "judges.assign", "Submission", subIds.length === 1 ? d.submissions.find((s) => s.id === subIds[0])!.ref : `${subIds.length} submissions`, { next: `${added} assignments` });
  }),
  listJudges: () => run(() => {
    const d = db();
    return d.judges.map((j) => {
      const asg = d.assignments.filter((a) => a.judgeId === j.userId);
      return { ...j, assigned: asg.length, completed: asg.filter((a) => d.evaluations.some((e) => e.submissionId === a.submissionId && e.judgeId === j.userId && e.status === "submitted")).length };
    });
  }),

  /* ── judging ── */
  getAssignedSubmissions: (jid) => run(() => {
    const d = db();
    return d.assignments.filter((a) => a.judgeId === jid).map((a) => {
      const s = d.submissions.find((x) => x.id === a.submissionId)!;
      const seg = segmentView(d, s.segmentSlug)!;
      return { ...s, segment: seg, evaluation: d.evaluations.find((e) => e.submissionId === s.id && e.judgeId === jid) ?? null, deadline: seg.admin.submissionDeadline };
    });
  }),
  getEvaluation: (jid, sid) => run(() => db().evaluations.find((e) => e.judgeId === jid && e.submissionId === sid) ?? null),
  saveEvaluationDraft: (input) => mutate((d) => upsertEvaluation(d, input, "draft")),
  submitEvaluation: (input) => mutate((d) => {
    const s = must(d.submissions.find((x) => x.id === input.submissionId), "Submission");
    const rubric = must(d.rubrics.find((r) => r.segmentSlug === s.segmentSlug && r.status === "published"), "Published rubric");
    for (const c of rubric.criteria) {
      const v = input.scores[c.id];
      if (v == null || Number.isNaN(v)) throw new ServiceError("validation", `Score "${c.name}" before submitting.`);
      if (v < 0 || v > c.maxScore) throw new ServiceError("validation", `"${c.name}" must be between 0 and ${c.maxScore}.`);
      if (c.requireFeedback && !input.feedback[c.id]?.trim()) throw new ServiceError("validation", `"${c.name}" requires written feedback.`);
    }
    const ev = upsertEvaluation(d, input, "submitted");
    const all = d.assignments.filter((a) => a.submissionId === s.id);
    if (all.every((a) => d.evaluations.some((e) => e.submissionId === s.id && e.judgeId === a.judgeId && e.status === "submitted"))) s.status = "evaluated";
    audit(d, "evaluation.submit", "Submission", s.ref);
    return ev;
  }),
  requestEvaluationCorrection: (id, reason) => mutate((d) => {
    const ev = must(d.evaluations.find((e) => e.id === id), "Evaluation");
    ev.status = "correction_requested";
    audit(d, "evaluation.correction", "Evaluation", id, { reason });
  }),

  /* ── results ── */
  getResults: (slug) => run(() => ({ ...computeResults(db(), slug), rubric: db().rubrics.find((r) => r.segmentSlug === slug) ?? null })),
  updateResultSet: (slug, patch) => mutate((d) => {
    let set = d.resultSets.find((r) => r.segmentSlug === slug);
    if (!set) d.resultSets.push((set = { segmentSlug: slug, status: "draft", aggregation: "weighted_mean", tieRule: "shared_rank", awards: {}, adjustments: [], feedbackReleased: false }));
    if (set.status === "published" && (patch.aggregation || patch.tieRule)) throw new ServiceError("forbidden", "Unpublish results before changing scoring rules.");
    Object.assign(set, patch);
    if (set.status === "approved" && (patch.aggregation || patch.tieRule || patch.awards)) set.status = "draft";
  }),
  adjustScore: (slug, submissionId, delta, reason) => mutate((d) => {
    if (!reason.trim()) throw new ServiceError("validation", "A reason is required for score adjustments.");
    const set = must(d.resultSets.find((r) => r.segmentSlug === slug), "Result set");
    if (set.status === "published") throw new ServiceError("forbidden", "Unpublish results before adjusting.");
    set.adjustments.push({ submissionId, delta, reason, by: currentUser(d)?.name ?? "admin", at: now() });
    set.status = "draft";
    audit(d, "results.adjust", "Submission", d.submissions.find((s) => s.id === submissionId)?.ref ?? submissionId, { next: `${delta > 0 ? "+" : ""}${delta}`, reason });
  }),
  setResultStatus: (slug, status, reason) => mutate((d) => {
    const set = must(d.resultSets.find((r) => r.segmentSlug === slug), "Result set");
    const { rows } = computeResults(d, slug);
    if (status === "approved" && rows.some((r) => !r.complete)) throw new ServiceError("validation", "Resolve missing evaluations before approving.");
    if (status === "published" && set.status !== "approved") throw new ServiceError("validation", "Approve results before publishing.");
    audit(d, `results.${status}`, "ResultSet", slug, { prev: set.status, next: status, reason });
    set.status = status;
    if (status === "approved") set.approvedAt = now();
    if (status === "published") {
      set.publishedAt = now();
      const subs = d.submissions.filter((s) => s.segmentSlug === slug);
      const pids = new Set(subs.flatMap((s) => (s.teamId ? d.teamMembers.filter((m) => m.teamId === s.teamId).map((m) => m.participantId) : [s.participantId!])));
      pids.forEach((pid) => notify(d, userOf(d, pid)!, { kind: "results", title: `Results published: ${segmentView(d, slug)?.name}`, body: "See how your team did.", href: "/portal/results", priority: "important" }));
    }
  }),

  /* ── comms ── */
  listAnnouncements: () => run(() => [...db().announcements].sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
  saveAnnouncement: (a) => mutate((d) => {
    if (!a.title.trim() || !a.message.trim()) throw new ServiceError("validation", "Title and message are required.");
    if (a.audience === "segment" && !a.segmentSlug) throw new ServiceError("validation", "Choose a segment for a segment audience.");
    let ann = a.id ? d.announcements.find((x) => x.id === a.id) : undefined;
    if (!ann) {
      ann = { id: `ann-${rand(6)}`, title: "", message: "", priority: "normal", audience: "all", attachments: [], status: "draft", pinned: false, publishAt: null, expiresAt: null, createdAt: now(), authorId: currentUser(d)?.id ?? "admin" };
      d.announcements.push(ann);
    }
    Object.assign(ann, a);
    if (ann.status === "published") deliver(d, ann.id);
    audit(d, `announcement.${ann.status}`, "Announcement", ann.title);
    return ann;
  }),
  setAnnouncementStatus: (id, status) => mutate((d) => {
    const a = must(d.announcements.find((x) => x.id === id), "Announcement");
    audit(d, `announcement.${status}`, "Announcement", a.title, { prev: a.status, next: status });
    a.status = status;
    if (status === "published") {
      a.publishAt = now();
      deliver(d, id);
    }
  }),
  audienceCount: (audience, slug) => run(() => audienceUsers(db(), audience, slug).length),

  /* ── schedule admin ── */
  saveActivity: (a) => mutate((d) => {
    if (a.start >= a.end) throw new ServiceError("validation", "End time must be after start time.");
    const i = d.schedule.findIndex((x) => x.id === a.id);
    if (i >= 0) d.schedule[i] = a;
    else d.schedule.push(a);
    d.scheduleStatus = "draft";
    audit(d, i >= 0 ? "schedule.update" : "schedule.create", "Activity", a.title);
  }),
  deleteActivity: (id) => mutate((d) => {
    const a = must(d.schedule.find((x) => x.id === id), "Activity");
    d.schedule = d.schedule.filter((x) => x.id !== id);
    d.scheduleStatus = "draft";
    audit(d, "schedule.delete", "Activity", a.title);
  }),
  setScheduleStatus: (status) => mutate((d) => {
    d.scheduleStatus = status;
    if (status === "published") {
      d.schedule.forEach((a) => (a.published = true));
      d.users.filter((u) => u.participantId).forEach((u) => notify(d, u.id, { kind: "schedule", title: "Schedule updated", body: "The tentative schedule changed. Check your timeline.", href: "/portal/schedule" }));
    }
    audit(d, `schedule.${status}`, "Schedule", "SWE-DAY 2027");
  }),

  /* ── certificates ── */
  listCertificatesAdmin: () => run(() => db().certificates.map((c) => ({ ...c, name: db().participants.find((p) => p.id === c.participantId)?.fullName ?? "" }))),
  generateEligibleCertificates: (category, slug) => mutate((d) => {
    let pids: string[];
    if (category === "participation") pids = [...new Set(d.checkIns.filter((c) => c.checkpoint === "main").map((c) => c.participantId))];
    else if (category === "competition") pids = d.segmentRegistrations.filter((s) => (!slug || s.segmentSlug === slug) && ["approved", "completed"].includes(s.status)).map((s) => s.participantId);
    else {
      const set = d.resultSets.find((r) => r.segmentSlug === slug && r.status === "published");
      if (!set) throw new ServiceError("validation", "Publish results for this segment first.");
      const subs = Object.keys(set.awards).map((id) => d.submissions.find((s) => s.id === id)!).filter(Boolean);
      pids = subs.flatMap((s) => (s.teamId ? d.teamMembers.filter((m) => m.teamId === s.teamId).map((m) => m.participantId) : [s.participantId!]));
    }
    let n = 0;
    for (const pid of new Set(pids)) {
      if (d.certificates.some((c) => c.participantId === pid && c.category === category && c.segmentSlug === slug)) continue;
      n++;
      const k = d.certificates.length + 1;
      const seg = slug ? segmentView(d, slug)?.name : undefined;
      d.certificates.push({ id: `cert-${rand(6)}`, ref: `SWE27-C-${pad(k)}`, participantId: pid, category, segmentSlug: slug, title: `${seg ? `${seg} — ` : ""}${{ participation: "Certificate of Participation", competition: "Competition Participation", achievement: "Certificate of Achievement", winner: "Winner / Runner-up", special: "Special Recognition" }[category]}`, status: "eligible" });
    }
    audit(d, "certificates.generate", "Certificate", category, { next: `${n} eligible` });
    return n;
  }),
  setCertificateStatus: (ids, status, reason) => mutate((d) => {
    d.certificates.filter((c) => ids.includes(c.id)).forEach((c) => {
      if (status === "issued" && c.status !== "approved") throw new ServiceError("validation", `${c.ref} must be approved before issuing.`);
      c.status = status;
      if (status === "issued") {
        c.issuedAt = now();
        notify(d, userOf(d, c.participantId)!, { kind: "certificate", title: "Certificate available (demo)", body: c.title, href: "/portal/certificates" });
      }
    });
    audit(d, `certificates.${status}`, "Certificate", `${ids.length} certificates`, { next: status, reason });
  }),

  /* ── staff & audit ── */
  listStaff: () => run(() => ({ users: db().users.filter((u) => u.staffRoleId), roles: db().staffRoles })),
  updateRolePermissions: (roleId, perms) => mutate((d) => {
    const r = must(d.staffRoles.find((x) => x.id === roleId), "Role");
    if (roleId === "role-super" && !perms.includes("staff.manage")) throw new ServiceError("validation", "Super Administrator must keep staff management.");
    audit(d, "role.permissions", "StaffRole", r.name, { prev: r.permissions.join(", "), next: perms.join(", ") });
    r.permissions = perms;
  }),
  assignStaff: (userId, roleId, scopes) => mutate((d) => {
    const u = must(d.users.find((x) => x.id === userId), "User");
    audit(d, "staff.assign", "User", u.email, { prev: u.staffRoleId, next: roleId });
    u.staffRoleId = roleId;
    u.segmentScopes = scopes;
  }),
  addStaff: ({ name, email, role, roleId, segmentScopes }) => mutate((d) => {
    if (d.users.some((u) => u.email.toLowerCase() === email.toLowerCase())) throw new ServiceError("conflict", "A user with this email exists.");
    const u: User = { id: `u-staff-${rand(5)}`, name, email, role, staffRoleId: roleId, segmentScopes };
    d.users.push(u);
    if (role === "judge") d.judges.push({ userId: u.id, name, organization: "", segmentSlugs: segmentScopes });
    audit(d, "staff.add", "User", email, { next: roleId });
    return u;
  }),
  listAuditLogs: () => run(() => db().auditLogs),
};

function upsertEvaluation(d: DemoDB, input: Pick<Evaluation, "judgeId" | "submissionId" | "scores" | "feedback" | "overall">, status: Evaluation["status"]) {
  if (!d.assignments.some((a) => a.judgeId === input.judgeId && a.submissionId === input.submissionId)) throw new ServiceError("forbidden", "This submission isn't assigned to you.");
  let ev = d.evaluations.find((e) => e.judgeId === input.judgeId && e.submissionId === input.submissionId);
  if (ev?.status === "submitted" && status === "draft") throw new ServiceError("forbidden", "Submitted evaluations can only be changed after an admin requests a correction.");
  const s = d.submissions.find((x) => x.id === input.submissionId)!;
  const rubric = d.rubrics.find((r) => r.segmentSlug === s.segmentSlug);
  if (!ev) {
    ev = { id: `ev-${rand(6)}`, judgeId: input.judgeId, submissionId: input.submissionId, rubricVersion: rubric?.version ?? 1, scores: {}, feedback: {}, overall: "", status, updatedAt: now() };
    d.evaluations.push(ev);
  }
  Object.assign(ev, { scores: input.scores, feedback: input.feedback, overall: input.overall, status: status === "draft" && ev.status === "correction_requested" ? "correction_requested" : status, updatedAt: now() });
  return ev;
}

function audienceUsers(d: DemoDB, audience: string, slug?: string) {
  if (audience === "all") return d.users.filter((u) => u.participantId);
  if (audience === "segment") {
    const pids = new Set(d.segmentRegistrations.filter((s) => s.segmentSlug === slug && s.status !== "withdrawn").map((s) => s.participantId));
    return d.users.filter((u) => u.participantId && pids.has(u.participantId));
  }
  if (audience === "team_leaders") {
    const leaders = new Set(activeTeams(d).map((t) => t.leaderId));
    return d.users.filter((u) => u.participantId && leaders.has(u.participantId));
  }
  if (audience === "judges") return d.users.filter((u) => u.role === "judge");
  if (audience === "volunteers") return d.users.filter((u) => u.role === "volunteer");
  return d.users.filter((u) => u.staffRoleId && u.role !== "judge" && u.role !== "volunteer");
}
function deliver(d: DemoDB, id: string) {
  const a = d.announcements.find((x) => x.id === id)!;
  for (const u of audienceUsers(d, a.audience, a.segmentSlug)) notify(d, u.id, { kind: a.audience === "segment" ? "segment" : "announcement", title: a.title, body: a.message.slice(0, 140), priority: a.priority, href: u.participantId ? "/portal/notifications" : undefined });
}

export { defaultWorkflow };
