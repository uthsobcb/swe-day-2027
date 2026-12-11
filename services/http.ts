"use client";

/**
 * Live implementation of EventService over /api/v1. The server decides everything (fees,
 * eligibility, permissions); this file only moves data and maps backend shapes to the UI's types.
 * Methods whose backend phase has not shipped reject with `unavailable`, so screens show an
 * honest error state instead of invented data.
 */
import { signIn, signOut } from "next-auth/react";
import type {
  AccountStatus, AuditLog, CheckIn, Participant, ParticipantCategory, Payment, PaymentStatus, Permission, Registration, RegistrationStatus,
  Role, ScheduleActivity, SegmentAdmin, SegmentRegistration, Ticket, TicketStatus, User,
} from "@/types/platform";
import type { Accent, SegmentCategory, VenueId, ScheduleCategory } from "@/types";
import type { AdminAnalytics, EventService, ParticipantDetail, ParticipantSegment, RegistrationRow, SegmentView, Session } from "./contracts";
import { ServiceError, type ServiceErrorCode } from "./errors";
import { segments as configSegments } from "@/config/segments";
import { bumpData, useSessionStore } from "@/stores/session-store";

/* ───────── transport ───────── */

const CODES: Record<number, ServiceErrorCode> = { 400: "validation", 401: "unauthenticated", 403: "forbidden", 404: "not_found", 409: "conflict", 413: "validation", 415: "validation", 422: "validation", 429: "rate_limited", 503: "unavailable" };

type Envelope<T> = { success: true; data: T; meta: { requestId: string; total?: number; totalPages?: number } } | { success: false; error: { code: string; message: string; details?: { path?: string; message: string }[] } };

async function call<T>(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<{ data: T; meta: Extract<Envelope<T>, { success: true }>["meta"] }> {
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

const notYet = (what: string) => () => Promise.reject(new ServiceError("unavailable", `${what} isn't connected to the live system yet.`));

/* ───────── backend shapes (subset used here) ───────── */

type BRole = "participant" | "superAdmin" | "eventAdmin" | "registrationManager" | "financeManager" | "segmentCoordinator" | "judge" | "checkInVolunteer" | "resourceVolunteer" | "contentManager";
type BParticipant = {
  _id: string; userId: string; participantReference: string; fullName: string; studentId: string; university: string; department: string; batch: string; phone: string;
  participantCategory: string; tShirtSize: string | null; dietaryPreference: string; accessibilityRequirements: string; createdAt: string;
  email?: string; emailVerified?: boolean; accountStatus?: string;
};
type BUser = { _id: string; name: string; email: string; primaryRole: BRole; accountStatus: string; emailVerifiedAt: string | null };
type BRegistration = {
  _id: string; registrationReference: string; participantId: string; registrationStatus: string; paymentStatus: string; verificationStatus: string;
  feeSnapshot?: { amountMinorUnits: number }; registeredAt: string | null; createdAt: string; confirmedAt?: string | null;
  statusHistory?: { at: string; by: string; from?: string; to: string; reason?: string }[];
};
type BSegment = {
  id: string; slug: string; name: string; shortName: string; description: string; category: string; accentColor: string; accentColor2: string | null; workflow: string;
  team: { required: boolean | null; maximumSize: number | null }; registration: { state: string; closesAt: string | null; capacity: number | null };
  submissions: { state: string; closesAt: string | null }; venues: string[]; externalUrl: string | null; lifecycleStatus: string;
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
      slug: s.slug, published: true, archived: s.lifecycleStatus === "archived", registration: WINDOW[s.registration.state] ?? "not_open", submissions: WINDOW[s.submissions.state] ?? "not_open",
      capacity: s.registration.capacity, registrationDeadline: s.registration.closesAt, submissionDeadline: s.submissions.closesAt, coordinatorIds: [], judgeIds: [],
      venueIds: s.venues as VenueId[], workflow: s.workflow as SegmentAdmin["workflow"], teamBased: !!s.team.required, teamMax: s.team.maximumSize, externalUrl: s.externalUrl,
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

/* ───────── session ───────── */

type Me = { user: BUser; participant: BParticipant | null; roles: BRole[]; permissions: string[] };

async function loadSession(): Promise<Session | null> {
  try {
    const me = await get<Me>("/auth/me");
    const role = me.roles.includes("superAdmin") ? "super_admin" : ROLE[me.roles.find((r) => r !== "participant") ?? me.user.primaryRole] ?? "participant";
    const user: User = { id: me.user._id, name: me.user.name, email: me.user.email, role, participantId: me.participant?._id, segmentScopes: [] };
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

  async getSegments() {
    return (await get<BSegment[]>("/segments")).map(toSegmentView);
  },
  async getSegment(slug) {
    try {
      return toSegmentView(await get<BSegment>(`/segments/${encodeURIComponent(slug)}`));
    } catch (e) {
      if (e instanceof ServiceError && e.code === "not_found") return null;
      throw e;
    }
  },
  async getSchedule() {
    return (await get<BSchedule[]>("/public/schedule")).map(toActivity);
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
    const [mine, all, sched] = await Promise.all([get<BSegmentReg[]>("/participants/me/segments"), get<BSegment[]>("/segments"), get<BSchedule[]>("/public/schedule")]);
    const bySlug = new Map(all.map((s) => [s.slug, s]));
    return mine
      .filter((sr) => sr.status !== "withdrawn" && sr.segment && bySlug.has(sr.segment.slug))
      .map((sr): ParticipantSegment => ({
        ...toSegmentView(bySlug.get(sr.segment!.slug)!),
        registration: toSegmentRegistration(sr, participantId),
        // Teams and submissions arrive in phase 4; until then none can exist.
        team: null,
        submission: null,
        schedule: sched.filter((a) => a.segments.includes(sr.segment!.slug)).map(toActivity),
      }));
  },
  async registerForSegment(participantId, slug) {
    const sr = await post<{ _id: string; status: string; registeredAt: string; rulesAcknowledgedAt: string | null }>(`/segments/${encodeURIComponent(slug)}/register`);
    return toSegmentRegistration({ id: sr._id, status: sr.status, registeredAt: sr.registeredAt, rulesAcknowledgedAt: sr.rulesAcknowledgedAt, segment: { slug } }, participantId);
  },
  withdrawFromSegment: (_pid, slug) => post(`/segments/${encodeURIComponent(slug)}/withdraw`).then(() => undefined),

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
  getNotifications: async () => [],
  getAnnouncementsFor: async () => [],
  getFavorites: async () => [],
  getParticipantResults: async () => [],
  getCertificates: async () => [],
  getTeamsForParticipant: async () => ({ teams: [], invitations: [] }),
  getSubmissionsForParticipant: async () => [],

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
      registration: BRegistration | null; participant: BParticipant; account: BUser | null; segments: (BSegmentReg & { _id: string })[];
      history: { _id: string; timestamp: string; actorId: string | null; actorName: string; actorRole: string; action: string; resourceType: string; reason: string | null }[];
    };
    const d = await get<Detail>(`/admin/participants/${participantId}`);
    const account = d.account;
    const participant = toParticipant(d.participant, { email: account?.email ?? "", emailVerified: !!account?.emailVerifiedAt, accountStatus: ACCOUNT[account?.accountStatus ?? ""] ?? "active" });
    const reg = d.registration;
    const [issued] = await call<BTicketAdmin[]>("GET", `/admin/tickets?q=${encodeURIComponent(d.participant.participantReference)}&pageSize=1`).then((r) => r.data, () => []);
    const ticket = issued ? adminTicket(issued) : null;
    const out: ParticipantDetail = {
      participant,
      user: { id: account?._id ?? "", name: account?.name ?? participant.fullName, email: account?.email ?? "", role: "participant", participantId, segmentScopes: [] },
      registration: reg ? toRegistration(reg) : { id: "", participantId, ref: "", createdAt: participant.createdAt, status: "pending", history: [] },
      payment: reg ? derivedPayment(reg) : derivedPayment({ _id: "", participantId, paymentStatus: "notRequired" } as BRegistration),
      ticket: ticket ?? derivedTicket(reg, participantId),
      checkIns: ticket?.checkIns ?? [],
      // Collections from later phases; none can exist yet.
      teams: [], submissions: [], certificates: [],
      segments: d.segments.map((s) => toSegmentRegistration({ ...s, id: s._id }, participantId)),
      activity: d.history.map((h) => ({ id: h._id, at: h.timestamp, actorId: h.actorId ?? "system", actorName: h.actorName, role: ROLE[h.actorRole as BRole] ?? "admin", action: h.action, resource: h.resourceType, resourceRef: reg?.registrationReference ?? "", reason: h.reason ?? undefined })),
    };
    return out;
  },
  async setRegistrationStatus(id, status, reason) {
    await post(`/admin/registrations/${id}/${actionPath(status)}`, reason ? { reason } : {});
  },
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

const LATER: Record<string, string> = {
  setPaymentStatus: "Payments", listPayments: "Payments",
  getTeamsForParticipant: "Teams", getTeam: "Teams", previewTeamByCode: "Teams", createTeam: "Teams", inviteTeamMember: "Teams", respondToInvitation: "Teams", joinTeamByCode: "Teams",
  removeTeamMember: "Teams", leaveTeam: "Teams", transferLeadership: "Teams", renameTeam: "Teams", disbandTeam: "Teams", acknowledgeRules: "Rule acknowledgement",
  getSubmissionForm: "Submissions", getSubmissionsForParticipant: "Submissions", getSubmission: "Submissions", saveSubmissionDraft: "Submissions", submitProject: "Submissions",
  getNotifications: "Notifications", markNotificationsRead: "Notifications", getAnnouncementsFor: "Announcements", getFavorites: "Schedule favourites", toggleFavorite: "Schedule favourites",
  getParticipantResults: "Results", getCertificates: "Certificates",
};

/** Every EventService method: implemented ones call the API, the rest fail with an explicit "not connected yet". */
export const httpService = new Proxy(implemented, {
  get(target, prop: string) {
    if (prop in target) return target[prop as keyof EventService];
    if (prop === "switchDemoUser" || prop === "simulateApproval") return notYet("Demo-only tools");
    return notYet(LATER[prop] ?? "This admin feature");
  },
}) as EventService;
