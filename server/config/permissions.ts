/**
 * Single source of truth for roles and permissions. Pure data, safe to import anywhere
 * (the admin UI reads it to render the permission matrix).
 */
export const PERMISSIONS = [
  "registration.read", "registration.approve", "registration.reject",
  "participant.read", "participant.update",
  "payment.read", "payment.verify", "payment.refund",
  "ticket.read", "ticket.issue", "ticket.revoke",
  "checkpoint.verify", "checkpoint.consume", "checkpoint.manage",
  "segment.create", "segment.update", "segment.publish",
  "team.manage",
  "submission.read", "submission.review",
  "judge.assign", "evaluation.submit",
  "result.approve", "result.publish",
  "announcement.manage",
  "certificate.issue", "certificate.revoke",
  "report.export", "staff.manage", "settings.manage", "audit.read",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLES = [
  "participant", "superAdmin", "eventAdmin", "registrationManager", "financeManager",
  "segmentCoordinator", "judge", "checkInVolunteer", "resourceVolunteer", "contentManager",
] as const;
export type Role = (typeof ROLES)[number];
export const STAFF_ROLES = ROLES.filter((r) => r !== "participant") as Exclude<Role, "participant">[];

/** What a role's grants are limited to. Scoped roles with an empty scope list can do nothing (deny by default). */
export type Scope = "global" | "segment" | "checkpoint";

const all = [...PERMISSIONS];

export const ROLE_DEFINITIONS: Record<Role, { label: string; scope: Scope; permissions: readonly Permission[] }> = {
  participant: { label: "Participant", scope: "global", permissions: [] },
  superAdmin: { label: "Super administrator", scope: "global", permissions: all },
  eventAdmin: { label: "Event administrator", scope: "global", permissions: all.filter((p) => p !== "staff.manage" && p !== "settings.manage") },
  registrationManager: {
    label: "Registration manager",
    scope: "global",
    permissions: ["registration.read", "registration.approve", "registration.reject", "participant.read", "participant.update", "ticket.read", "ticket.issue", "ticket.revoke", "report.export"],
  },
  financeManager: {
    label: "Finance manager",
    scope: "global",
    permissions: ["payment.read", "payment.verify", "payment.refund", "registration.read", "participant.read", "report.export"],
  },
  segmentCoordinator: {
    label: "Segment coordinator",
    scope: "segment",
    permissions: ["segment.update", "team.manage", "submission.read", "submission.review", "judge.assign", "announcement.manage", "participant.read"],
  },
  judge: { label: "Judge", scope: "segment", permissions: ["evaluation.submit"] },
  checkInVolunteer: { label: "Check-in volunteer", scope: "checkpoint", permissions: ["checkpoint.verify", "checkpoint.consume"] },
  resourceVolunteer: { label: "Resource volunteer", scope: "checkpoint", permissions: ["checkpoint.verify", "checkpoint.consume"] },
  contentManager: { label: "Content manager", scope: "global", permissions: ["announcement.manage"] },
};

/** Roles only a super administrator may grant or revoke. */
export const PRIVILEGED_ROLES: readonly Role[] = ["superAdmin", "eventAdmin"];
