/**
 * Service contract. The UI depends ONLY on this interface.
 * services/mock.ts implements it against an in-browser demo store; a future HTTP client
 * implements the same interface against the real backend.
 */
import type {
  Announcement, AppNotification, AuditLog, Certificate, CheckIn, CheckpointId, CustomSegment, Evaluation, Judge, Participant,
  EventSettingsView, Integrations, Payment, PaymentAccount, PaymentOptions, PaymentStatus, Permission, Registration, RegistrationStatus, Result, ResultSet, Rubric, RubricCriterion, ScheduleActivity,
  SegmentAdmin, SegmentRegistration, StaffRole, Submission, SubmissionField, SubmissionForm, SubmissionStatus, Team, TeamInvitation,
  TeamMember, TeamStatus, Ticket, TicketStatus, User, AnswerValue, Audience, Role,
} from "@/types/platform";
import type { Accent, SegmentCategory } from "@/types";

export type Session = { user: User; participant: Participant | null; permissions: Permission[] };

/** A segment as the platform sees it: public config + admin settings merged. */
export type SegmentView = {
  slug: string;
  name: string;
  short: string;
  category: SegmentCategory;
  accent: Accent;
  accent2?: Accent;
  description: string;
  custom: boolean;
  admin: SegmentAdmin;
};

export type ParticipantSegment = SegmentView & {
  registration: SegmentRegistration;
  team: (Team & { members: (TeamMember & { name: string })[] }) | null;
  submission: Submission | null;
  schedule: ScheduleActivity[];
};

export type TeamView = Team & {
  members: (TeamMember & { name: string; ref: string })[];
  invitations: (TeamInvitation & { name: string })[];
  segment: SegmentView;
  submission: Submission | null;
};

export type RegistrationRow = {
  id: string;
  ref: string;
  participantId: string;
  name: string;
  studentId: string;
  department: string;
  batch: string;
  email: string;
  category: Participant["category"];
  segments: string[];
  createdAt: string;
  status: RegistrationStatus;
  payment: PaymentStatus;
  ticket: TicketStatus;
  checkedIn: boolean;
};

export type ParticipantDetail = {
  participant: Participant;
  user: User;
  registration: Registration;
  payment: Payment;
  ticket: Ticket;
  checkIns: CheckIn[];
  segments: SegmentRegistration[];
  teams: TeamView[];
  submissions: Submission[];
  certificates: Certificate[];
  activity: AuditLog[];
};

export type VerifyOutcome =
  | { kind: "valid"; ticket: Ticket; participant: Participant }
  | { kind: "already"; ticket: Ticket; participant: Participant; previous: CheckIn }
  | { kind: "pending"; ticket: Ticket; participant: Participant }
  | { kind: "blocked"; ticket: Ticket; participant: Participant; reason: string }
  | { kind: "invalid"; reason: string }
  | { kind: "unverified"; reason: string };

export type AdminAnalytics = {
  totals: Record<"registrations" | "confirmed" | "pending" | "paymentsVerified" | "paymentsPending" | "ticketsIssued" | "checkedIn" | "activeTeams" | "submissions" | "pendingEvaluations" | "capacityRemaining", number>;
  growth: { date: string; count: number; cumulative: number }[];
  byDepartment: { name: string; count: number }[];
  byBatch: { name: string; count: number }[];
  bySegment: { slug: string; name: string; count: number; accent: Accent }[];
  registrationStatus: { name: RegistrationStatus; count: number }[];
  paymentStatus: { name: PaymentStatus; count: number }[];
  submissionCompletion: { slug: string; name: string; submitted: number; draft: number }[];
  checkInsByHour: { hour: string; count: number }[];
};

export type SubmissionRow = Submission & { segmentName: string; ownerName: string; judges: { id: string; name: string }[]; evaluated: number };

export type NewRegistration = {
  fullName: string; studentId: string; email: string; phone: string; department: string; university: string; batch: string;
  category: Participant["category"]; segments: string[]; tshirt: Participant["tshirt"]; dietary: string; accessibility: string;
  authMethod: "password" | "passwordless";
  /** Sent once over HTTPS to be hashed server-side; never stored on the client. */
  password?: string;
  /** A transfer already made to one of the listed accounts; finance staff verify it. */
  payment?: { method: string; transactionId: string };
};

export interface EventService {
  /* auth & session (DEMO — not real authentication) */
  getSession(): Promise<Session | null>;
  switchDemoUser(userId: string): Promise<Session>;
  login(email: string, password: string): Promise<Session>;
  logout(): Promise<void>;
  /** ticket is null until the registration is confirmed; signedIn says whether a session was started. */
  registerParticipant(input: NewRegistration): Promise<{ participant: Participant; registration: Registration; ticket: Ticket | null; signedIn: boolean }>;
  /** Demo: the 6-digit code. Live: the token from the emailed link. */
  verifyEmail(code: string): Promise<void>;
  resendVerification(email: string): Promise<void>;
  simulateApproval(participantId: string): Promise<void>;
  requestPasswordReset(email: string): Promise<void>;
  resetPassword(token: string, password: string): Promise<void>;
  changePassword(current: string, next: string): Promise<void>;

  /* participant */
  getParticipant(id: string): Promise<Participant>;
  updateParticipant(id: string, patch: Partial<Participant>): Promise<Participant>;
  getParticipantTicket(participantId: string): Promise<Ticket>;
  getParticipantSegments(participantId: string): Promise<ParticipantSegment[]>;
  /** feeDue: BDT now owed for this segment (added after registration), 0 when free. */
  registerForSegment(participantId: string, slug: string): Promise<SegmentRegistration & { feeDue: number }>;
  withdrawFromSegment(participantId: string, slug: string): Promise<void>;
  acknowledgeRules(participantId: string, slug: string): Promise<void>;
  getNotifications(userId: string): Promise<AppNotification[]>;
  markNotificationsRead(ids: string[]): Promise<void>;
  getAnnouncementsFor(userId: string): Promise<Announcement[]>;
  getFavorites(userId: string): Promise<string[]>;
  toggleFavorite(userId: string, activityId: string): Promise<string[]>;
  getParticipantResults(participantId: string): Promise<{ segment: SegmentView; submission: Submission; result: Result | null; published: boolean; feedback: Evaluation[] }[]>;
  getCertificates(participantId: string): Promise<Certificate[]>;
  /** Public: whether a fee is collected and the active accounts to pay into. */
  getPaymentOptions(): Promise<PaymentOptions>;
  /** Every payment the signed-in participant owes or paid: the registration fee and any segment add-ons. */
  getMyPayments(): Promise<Payment[]>;
  submitPaymentEvidence(paymentId: string, evidence: { method: string; transactionId: string }): Promise<void>;

  /* segments & schedule */
  getSegments(opts?: { includeUnpublished?: boolean }): Promise<SegmentView[]>;
  /** includeUnpublished: the staff view (drafts, publication state, assigned staff). */
  getSegment(slug: string, opts?: { includeUnpublished?: boolean }): Promise<SegmentView | null>;
  getSchedule(opts?: { includeUnpublished?: boolean }): Promise<ScheduleActivity[]>;

  /* teams */
  getTeamsForParticipant(participantId: string): Promise<{ teams: TeamView[]; invitations: (TeamInvitation & { team: TeamView })[] }>;
  getTeam(teamId: string): Promise<TeamView>;
  previewTeamByCode(code: string): Promise<TeamView>;
  createTeam(input: { segmentSlug: string; name: string; description: string; leaderId: string }): Promise<TeamView>;
  inviteTeamMember(teamId: string, query: string): Promise<TeamInvitation>;
  respondToInvitation(invitationId: string, accept: boolean): Promise<void>;
  joinTeamByCode(code: string, participantId: string): Promise<TeamView>;
  removeTeamMember(teamId: string, participantId: string): Promise<void>;
  leaveTeam(teamId: string, participantId: string): Promise<void>;
  transferLeadership(teamId: string, participantId: string): Promise<void>;
  renameTeam(teamId: string, name: string): Promise<void>;
  disbandTeam(teamId: string): Promise<void>;

  /* submissions */
  getSubmissionForm(slug: string, opts?: { draft?: boolean }): Promise<SubmissionForm | null>;
  getSubmissionsForParticipant(participantId: string): Promise<(Submission & { segment: SegmentView; deadline: string | null; open: boolean })[]>;
  getSubmission(id: string): Promise<Submission>;
  saveSubmissionDraft(input: { segmentSlug: string; participantId: string; answers: Record<string, AnswerValue>; title?: string }): Promise<Submission>;
  submitProject(submissionId: string, participantId: string): Promise<Submission>;

  /* admin: people */
  getAdminAnalytics(): Promise<AdminAnalytics>;
  listRegistrations(): Promise<RegistrationRow[]>;
  getParticipantDetail(participantId: string): Promise<ParticipantDetail>;
  setRegistrationStatus(registrationId: string, status: RegistrationStatus, reason?: string): Promise<void>;
  setRegistrationStatusBulk(ids: string[], status: RegistrationStatus, reason?: string): Promise<void>;
  setPaymentStatus(paymentId: string, status: PaymentStatus, reason?: string): Promise<void>;
  /** On/off status of this deployment's integrations (never their credentials). */
  getIntegrations(): Promise<Integrations>;
  getEventSettings(): Promise<EventSettingsView>;
  updateEventSettings(patch: Partial<Omit<EventSettingsView, "reservedCount">>): Promise<EventSettingsView>;
  listPaymentAccounts(): Promise<{ paymentRequired: boolean; accounts: PaymentAccount[] }>;
  savePaymentAccounts(input: { paymentRequired: boolean; accounts: PaymentAccount[] }): Promise<unknown>;
  listPayments(): Promise<(Payment & { name: string; registrationRef: string })[]>;
  assignSegment(participantId: string, slug: string): Promise<void>;
  addParticipantNote(participantId: string, text: string): Promise<void>;
  setAccountStatus(participantId: string, status: Participant["accountStatus"], reason?: string): Promise<void>;

  /* admin: tickets & check-in */
  listTickets(): Promise<(Ticket & { name: string; category: Participant["category"]; checkIns: CheckIn[] })[]>;
  setTicketStatus(ticketId: string, status: TicketStatus, reason?: string): Promise<void>;
  reissueTicket(ticketId: string, reason?: string): Promise<Ticket>;
  verifyTicket(input: string, checkpoint: CheckpointId): Promise<VerifyOutcome>;
  checkInParticipant(ticketId: string, checkpoint: CheckpointId): Promise<CheckIn>;
  listCheckIns(): Promise<(CheckIn & { name: string; passNo: string })[]>;
  searchParticipants(query: string): Promise<(Participant & { passNo: string; ticketStatus: TicketStatus })[]>;

  /* admin: segments, forms, rubrics */
  updateSegmentAdmin(slug: string, patch: Partial<SegmentAdmin>, reason?: string): Promise<void>;
  createSegment(input: CustomSegment & Partial<SegmentAdmin>): Promise<SegmentView>;
  duplicateSegment(slug: string): Promise<SegmentView>;
  saveFormDraft(slug: string, fields: SubmissionField[]): Promise<SubmissionForm>;
  publishForm(slug: string): Promise<SubmissionForm>;
  getRubric(slug: string): Promise<Rubric | null>;
  saveRubricDraft(slug: string, criteria: RubricCriterion[]): Promise<Rubric>;
  publishRubric(slug: string): Promise<Rubric>;

  /* admin: teams & submissions */
  listTeamsAdmin(): Promise<TeamView[]>;
  setTeamStatus(teamId: string, status: TeamStatus, reason?: string): Promise<void>;
  flagTeam(teamId: string, reason: string): Promise<void>;
  listSubmissionsAdmin(): Promise<SubmissionRow[]>;
  setSubmissionStatus(id: string, status: SubmissionStatus, reason?: string): Promise<void>;
  addSubmissionNote(id: string, text: string): Promise<void>;
  assignJudges(submissionIds: string[], judgeIds: string[]): Promise<void>;
  listJudges(): Promise<(Judge & { assigned: number; completed: number })[]>;

  /* judging */
  getAssignedSubmissions(judgeId: string): Promise<(Submission & { segment: SegmentView; evaluation: Evaluation | null; deadline: string | null })[]>;
  getEvaluation(judgeId: string, submissionId: string): Promise<Evaluation | null>;
  saveEvaluationDraft(input: Pick<Evaluation, "judgeId" | "submissionId" | "scores" | "feedback" | "overall">): Promise<Evaluation>;
  submitEvaluation(input: Pick<Evaluation, "judgeId" | "submissionId" | "scores" | "feedback" | "overall">): Promise<Evaluation>;
  requestEvaluationCorrection(evaluationId: string, reason: string): Promise<void>;

  /* results */
  getResults(slug: string): Promise<{ set: ResultSet; rows: Result[]; rubric: Rubric | null }>;
  updateResultSet(slug: string, patch: Partial<Pick<ResultSet, "aggregation" | "tieRule" | "awards" | "feedbackReleased">>): Promise<void>;
  adjustScore(slug: string, submissionId: string, delta: number, reason: string): Promise<void>;
  setResultStatus(slug: string, status: ResultSet["status"], reason?: string): Promise<void>;

  /* comms */
  listAnnouncements(): Promise<Announcement[]>;
  saveAnnouncement(a: Partial<Announcement> & Pick<Announcement, "title" | "message" | "audience">): Promise<Announcement>;
  setAnnouncementStatus(id: string, status: Announcement["status"]): Promise<void>;
  audienceCount(audience: Audience, segmentSlug?: string): Promise<number>;

  /* schedule admin */
  saveActivity(a: ScheduleActivity): Promise<void>;
  deleteActivity(id: string): Promise<void>;
  setScheduleStatus(status: "draft" | "published"): Promise<void>;

  /* certificates */
  listCertificatesAdmin(): Promise<(Certificate & { name: string })[]>;
  generateEligibleCertificates(category: Certificate["category"], segmentSlug?: string): Promise<number>;
  setCertificateStatus(ids: string[], status: Certificate["status"], reason?: string): Promise<void>;

  /* staff & audit */
  listStaff(): Promise<{ users: User[]; roles: StaffRole[] }>;
  updateRolePermissions(roleId: string, permissions: Permission[]): Promise<void>;
  assignStaff(userId: string, roleId: string, segmentScopes: string[], checkpointScopes?: string[]): Promise<void>;
  addStaff(input: { name: string; email: string; role: Role; roleId: string; segmentScopes: string[]; checkpointScopes?: string[] }): Promise<User>;
  listAuditLogs(): Promise<AuditLog[]>;
}
