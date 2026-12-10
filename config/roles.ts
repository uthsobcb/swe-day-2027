import type { Permission, Role, StaffRole } from "@/types/platform";

export const permissionLabels: Record<Permission, string> = {
  "participants.view": "View participants",
  "participants.edit": "Edit participants",
  "payments.manage": "Manage payments",
  "tickets.verify": "Verify tickets",
  "segments.manage": "Manage segments",
  "submissions.review": "Review submissions",
  "judges.assign": "Assign judges",
  "evaluations.submit": "Evaluate projects",
  "results.publish": "Publish results",
  "announcements.manage": "Manage announcements",
  "records.export": "Export records",
  "staff.manage": "Manage staff",
};
export const allPermissions = Object.keys(permissionLabels) as Permission[];

/** Seed staff roles (editable in /admin/staff). */
export const defaultStaffRoles: StaffRole[] = [
  { id: "role-super", name: "Super Administrator", description: "Full access, including staff and roles.", permissions: allPermissions, segmentScoped: false },
  { id: "role-admin", name: "Event Administrator", description: "Runs the event end to end.", permissions: allPermissions.filter((p) => p !== "staff.manage"), segmentScoped: false },
  { id: "role-registration", name: "Registration Manager", description: "Registrations, tickets and participant records.", permissions: ["participants.view", "participants.edit", "tickets.verify", "records.export"], segmentScoped: false },
  { id: "role-finance", name: "Finance Manager", description: "Payment verification and finance exports.", permissions: ["participants.view", "payments.manage", "records.export"], segmentScoped: false },
  { id: "role-coordinator", name: "Segment Coordinator", description: "Manages assigned segments, teams and submissions.", permissions: ["participants.view", "segments.manage", "submissions.review", "judges.assign", "announcements.manage"], segmentScoped: true },
  { id: "role-judge", name: "Judge", description: "Evaluates assigned submissions.", permissions: ["evaluations.submit"], segmentScoped: true },
  { id: "role-checkin", name: "Check-in Volunteer", description: "Scans tickets at entry points.", permissions: ["tickets.verify"], segmentScoped: false },
  { id: "role-resources", name: "Resource Distribution Volunteer", description: "Lunch and T-shirt distribution checkpoints.", permissions: ["tickets.verify"], segmentScoped: false },
  { id: "role-content", name: "Content Manager", description: "Announcements, guests and sponsors.", permissions: ["announcements.manage"], segmentScoped: false },
];

/** Which app each demo role lands in. Frontend routing only — never a security boundary. */
export const roleHome: Record<Role, string> = {
  participant: "/portal",
  team_leader: "/portal",
  coordinator: "/admin",
  judge: "/judge",
  volunteer: "/admin/check-in",
  admin: "/admin",
  super_admin: "/admin",
};

export const roleLabel: Record<Role, string> = {
  participant: "Participant",
  team_leader: "Team leader",
  coordinator: "Segment coordinator",
  judge: "Judge",
  volunteer: "Check-in volunteer",
  admin: "Administrator",
  super_admin: "Super administrator",
};

export const isParticipantRole = (r: Role) => r === "participant" || r === "team_leader";
export const isStaffRole = (r: Role) => r === "coordinator" || r === "volunteer" || r === "admin" || r === "super_admin";
