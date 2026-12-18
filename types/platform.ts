/**
 * Domain model for the SWE-DAY platform (participant portal, admin, judging).
 * Backend-agnostic: the mock service and a future API both speak these types.
 * All seeded records are fictional.
 */
import type { Accent, SegmentCategory, VenueId, ScheduleCategory } from "./index";

export type ID = string;
export type ISODate = string;

export type StatusEvent = { at: ISODate; by: string; from?: string; to: string; reason?: string };
export type Note = { id: ID; at: ISODate; by: string; text: string };

/* ───────── Identity & access ───────── */
export type Role = "participant" | "team_leader" | "coordinator" | "judge" | "volunteer" | "admin" | "super_admin";

export type Permission =
  | "participants.view" | "participants.edit" | "payments.manage" | "tickets.verify" | "segments.manage"
  | "submissions.review" | "judges.assign" | "evaluations.submit" | "results.publish" | "announcements.manage"
  | "records.export" | "staff.manage";

export type StaffRole = { id: ID; name: string; description: string; permissions: Permission[]; segmentScoped: boolean; checkpointScoped?: boolean };

export type User = {
  id: ID;
  name: string;
  email: string;
  role: Role;
  participantId?: ID;
  staffRoleId?: ID;
  /** Segment slugs a coordinator/judge is limited to. Empty = all. */
  segmentScopes: string[];
  /** Profile picture from Google sign-in, if they used it. */
  image?: string;
  /** Checkpoint ids a volunteer is limited to. */
  checkpointScopes?: string[];
  organization?: string;
};

/* ───────── Participants & registration ───────── */
export type ParticipantCategory = "Student" | "Faculty" | "Alumni" | "Guest";
export type AccountStatus = "pending_verification" | "active" | "suspended";

export type Participant = {
  id: ID;
  userId: ID;
  ref: string; // SWE27-R-0001
  fullName: string;
  studentId: string;
  email: string;
  phone: string;
  department: string;
  university: string;
  batch: string;
  category: ParticipantCategory;
  tshirt: "" | "XS" | "S" | "M" | "L" | "XL" | "XXL";
  dietary: string;
  accessibility: string;
  emailVerified: boolean;
  accountStatus: AccountStatus;
  createdAt: ISODate;
  notes: Note[];
};

export type RegistrationStatus = "pending" | "approved" | "correction_requested" | "rejected" | "cancelled";
export type Registration = { id: ID; participantId: ID; ref: string; createdAt: ISODate; status: RegistrationStatus; history: StatusEvent[] };

export type PaymentStatus = "not_required" | "pending" | "verified" | "rejected" | "refunded" | "failed" | "waived" | "cancelled";
export type Payment = {
  id: ID;
  ref: string;
  registrationId: ID;
  participantId: ID;
  method: string;
  expected: number;
  received: number;
  transactionRef: string;
  evidence?: string;
  status: PaymentStatus;
  /** Why finance staff rejected the reported transfer (shown to the participant). */
  rejectionReason?: string;
  /** "Registration fee", or the name of a segment added after registration. */
  purpose?: string;
  history: StatusEvent[];
};

export type TicketStatus = "registration_pending" | "payment_pending" | "verification_pending" | "valid" | "checked_in" | "suspended" | "cancelled";
export type Ticket = {
  id: ID;
  participantId: ID;
  passNo: string; // SWE27-P-0001
  /** Opaque demo credential carried by the QR. Never personal data. */
  credential: string;
  status: TicketStatus;
  issuedAt: ISODate | null;
  version: number;
  revokedCredentials: string[];
  history: StatusEvent[];
};

export type CheckpointId = "main" | "competition" | "lunch" | "tshirt" | "concert";
export type CheckIn = { id: ID; ticketId: ID; participantId: ID; checkpoint: CheckpointId; at: ISODate; by: string; location: string };
export type ResourceDistribution = { checkpoint: CheckpointId; label: string; eligible: number; distributed: number };

/* ───────── Segments ───────── */
export type SegmentRegistrationStatus = "interested" | "pending_approval" | "registered" | "approved" | "rejected" | "completed" | "disqualified" | "withdrawn";
export type SegmentRegistration = { id: ID; participantId: ID; segmentSlug: string; status: SegmentRegistrationStatus; at: ISODate; rulesAcknowledged: boolean };

export type WorkflowKind = "project" | "research" | "showcase" | "security-ctf" | "security-bug" | "sports" | "cultural" | "session";
export type WorkspaceTab = "overview" | "rules" | "team" | "submission" | "announcements" | "schedule" | "results";

/** Admin-managed settings layered over the public segment config. */
export type SegmentAdmin = {
  slug: string;
  published: boolean;
  archived: boolean;
  registration: "not_open" | "open" | "closed";
  submissions: "not_open" | "open" | "closed";
  capacity: number | null;
  registrationDeadline: ISODate | null;
  submissionDeadline: ISODate | null;
  coordinatorIds: ID[];
  judgeIds: ID[];
  venueIds: VenueId[];
  workflow: WorkflowKind;
  teamBased: boolean;
  /** null = not yet confirmed by organizers */
  teamMax: number | null;
  externalUrl: string | null;
};

/** A segment created in the admin panel (public segments come from config/segments.ts). */
export type CustomSegment = {
  slug: string;
  name: string;
  short: string;
  category: SegmentCategory;
  accent: Accent;
  description: string;
};

/* ───────── Teams ───────── */
export type TeamStatus = "forming" | "complete" | "approved" | "correction_requested" | "locked" | "disbanded";
export type Team = {
  id: ID;
  ref: string;
  name: string;
  segmentSlug: string;
  description: string;
  leaderId: ID;
  code: string;
  status: TeamStatus;
  createdAt: ISODate;
  history: StatusEvent[];
  flagged?: string;
};
export type TeamMember = { teamId: ID; participantId: ID; role: "leader" | "member"; joinedAt: ISODate };
export type TeamInvitation = { id: ID; teamId: ID; participantId: ID; invitedBy: ID; status: "pending" | "accepted" | "declined" | "revoked"; at: ISODate };

/* ───────── Forms & submissions ───────── */
export type FieldType =
  | "short_text" | "long_text" | "rich_text" | "number" | "email" | "url" | "select" | "radio" | "checkboxes" | "date"
  | "file" | "image" | "video_url" | "repo_url" | "files" | "heading" | "instructions" | "acknowledgement";

export type SubmissionField = {
  id: ID;
  type: FieldType;
  label: string;
  description?: string;
  placeholder?: string;
  required: boolean;
  options?: string[];
  accept?: string[]; // e.g. [".pdf", "image/*"]
  maxSizeMB?: number;
  /** Show only when another field equals a value. */
  showIf?: { fieldId: ID; equals: string };
};

export type SubmissionForm = {
  id: ID;
  segmentSlug: string;
  version: number;
  status: "draft" | "published";
  fields: SubmissionField[];
  updatedAt: ISODate;
  publishedVersions: { version: number; publishedAt: ISODate; fields: SubmissionField[] }[];
};

/** File metadata only. Bytes never leave the browser in the demo. */
export type Attachment = { id: ID; name: string; size: number; type: string };
export type AnswerValue = string | number | boolean | string[] | Attachment[] | null;

export type SubmissionStatus =
  | "not_started" | "draft" | "submitted" | "resubmitted" | "under_review" | "changes_requested" | "accepted" | "evaluated" | "rejected" | "closed";

export type SubmissionVersion = { version: number; kind: "draft" | "submitted"; savedAt: ISODate; by: ID; answers: Record<ID, AnswerValue> };

export type Submission = {
  id: ID;
  ref: string;
  segmentSlug: string;
  formVersion: number;
  ownerType: "team" | "individual";
  teamId?: ID;
  participantId?: ID;
  title: string;
  answers: Record<ID, AnswerValue>;
  status: SubmissionStatus;
  createdAt: ISODate;
  updatedAt: ISODate;
  submittedAt?: ISODate;
  versions: SubmissionVersion[];
  history: StatusEvent[];
  internalNotes: Note[];
  /** Saved edits since the last submit; staff still see the submitted copy. */
  unsubmittedChanges?: boolean;
};

/* ───────── Judging ───────── */
export type RubricCriterion = {
  id: ID;
  name: string;
  description: string;
  maxScore: number;
  weight: number; // percentage
  instructions: string;
  levels: { label: string; score: number }[];
  requireFeedback: boolean;
};
export type Rubric = { id: ID; segmentSlug: string; version: number; status: "draft" | "published"; criteria: RubricCriterion[]; updatedAt: ISODate };

export type Judge = { userId: ID; name: string; organization: string; segmentSlugs: string[] };
export type JudgeAssignment = { id: ID; judgeId: ID; submissionId: ID; assignedAt: ISODate };
export type Evaluation = {
  id: ID;
  judgeId: ID;
  submissionId: ID;
  rubricVersion: number;
  scores: Record<ID, number>;
  feedback: Record<ID, string>;
  overall: string;
  status: "draft" | "submitted" | "correction_requested";
  updatedAt: ISODate;
};

export type Aggregation = "mean" | "weighted_mean" | "sum";
export type TieRule = "shared_rank" | "highest_max_criterion";
export type ResultSet = {
  segmentSlug: string;
  status: "draft" | "approved" | "published";
  aggregation: Aggregation;
  tieRule: TieRule;
  awards: Record<ID, string>; // submissionId -> award label
  adjustments: { submissionId: ID; delta: number; reason: string; by: string; at: ISODate }[];
  approvedAt?: ISODate;
  publishedAt?: ISODate;
  feedbackReleased: boolean;
};
export type Result = {
  submissionId: ID;
  segmentSlug: string;
  title: string;
  ownerName: string;
  judgeScores: { judgeId: ID; judgeName: string; total: number | null }[];
  aggregate: number | null;
  rank: number | null;
  award?: string;
  complete: boolean;
  /** Shares its rank with another submission; flagged for review, never broken silently. */
  tied?: boolean;
};

/* ───────── Schedule, comms, certificates ───────── */
export type ScheduleActivity = {
  id: ID;
  start: string;
  end: string;
  title: string;
  venues: VenueId[];
  category: ScheduleCategory;
  segments?: string[];
  description?: string;
  coordinator?: string;
  published: boolean;
};

export type Audience = "all" | "segment" | "team_leaders" | "judges" | "volunteers" | "staff";
export type Announcement = {
  id: ID;
  title: string;
  message: string;
  priority: "normal" | "important" | "urgent";
  audience: Audience;
  segmentSlug?: string;
  attachments: Attachment[];
  status: "draft" | "scheduled" | "published" | "archived";
  pinned: boolean;
  publishAt: ISODate | null;
  expiresAt: ISODate | null;
  createdAt: ISODate;
  authorId: ID;
};

export type NotificationKind = "announcement" | "segment" | "team_invite" | "submission" | "schedule" | "payment" | "results" | "certificate";
export type AppNotification = {
  id: ID;
  userId: ID;
  kind: NotificationKind;
  title: string;
  body: string;
  href?: string;
  priority: "normal" | "important" | "urgent";
  read: boolean;
  at: ISODate;
};

export type CertificateCategory = "participation" | "competition" | "achievement" | "winner" | "special";
export type Certificate = {
  id: ID;
  ref: string;
  participantId: ID;
  category: CertificateCategory;
  segmentSlug?: string;
  title: string;
  status: "eligible" | "approved" | "issued" | "revoked";
  issuedAt?: ISODate;
};

export type AuditLog = {
  id: ID;
  at: ISODate;
  actorId: ID;
  actorName: string;
  role: Role;
  action: string;
  resource: string;
  resourceRef: string;
  reason?: string;
  prev?: string;
  next?: string;
};

/* ───────── The whole demo database ───────── */
/** An account participants send fees to. Numbers are entered by finance staff, never hard-coded. */
export type PaymentAccount = {
  key: string;
  provider: string;
  accountType: "personal" | "merchant" | "agent" | "bank";
  accountNumber: string;
  accountName: string;
  instructions: string;
  /** Text inside the account's Bangla QR, drawn as a QR code for payers. */
  qrPayload?: string;
  active: boolean;
};
export type EventSettingsView = {
  eventDate: string | null; registrationEnabled: boolean; registrationOpensAt: string | null; registrationClosesAt: string | null;
  maximumParticipants: number | null; reservedCount: number; emailVerificationRequired: boolean; manualApprovalRequired: boolean;
  contactEmail: string | null; contactPhone: string | null;
};
export type Integrations = { database: boolean; email: boolean; googleSignIn: boolean; onlinePayments: boolean; fileUploads: boolean; certificates: boolean };
export type PaymentOptions = { paymentRequired: boolean; currency: string; accounts: Omit<PaymentAccount, "active">[] };

export type DemoDB = {
  users: User[];
  staffRoles: StaffRole[];
  participants: Participant[];
  registrations: Registration[];
  payments: Payment[];
  tickets: Ticket[];
  checkIns: CheckIn[];
  segmentAdmin: SegmentAdmin[];
  customSegments: CustomSegment[];
  segmentRegistrations: SegmentRegistration[];
  teams: Team[];
  teamMembers: TeamMember[];
  invitations: TeamInvitation[];
  forms: SubmissionForm[];
  submissions: Submission[];
  judges: Judge[];
  assignments: JudgeAssignment[];
  rubrics: Rubric[];
  evaluations: Evaluation[];
  resultSets: ResultSet[];
  schedule: ScheduleActivity[];
  scheduleStatus: "draft" | "published";
  announcements: Announcement[];
  notifications: AppNotification[];
  certificates: Certificate[];
  auditLogs: AuditLog[];
  /** userId -> favourite schedule activity ids */
  favorites: Record<ID, ID[]>;
  counters: Record<string, number>;
  paymentAccounts: PaymentAccount[];
};
