import "server-only";
import { Types, type ClientSession } from "mongoose";
import { PERMISSIONS, ROLE_DEFINITIONS, STAFF_ROLES, type Role } from "@/server/config/permissions";
import { withTransaction } from "@/server/database/transaction";
import { Checkpoint } from "@/server/models/checkpoint.model";
import { Counter } from "@/server/models/counter.model";
import { RoleAssignment } from "@/server/models/role-assignment.model";
import { Segment } from "@/server/models/segment.model";
import { User, normalizeEmail } from "@/server/models/user.model";
import { audit } from "@/server/modules/audit/audit.service";
import { issueToken } from "@/server/modules/auth/auth.service";
import { currentEvent } from "@/server/modules/event/event.service";
import type { Actor } from "@/server/security/authentication";
import { assertCanGrant, requirePermission } from "@/server/security/authorization";
import { conflict, forbidden, invalid, notFound } from "@/server/utils/errors";
import type { GrantInput, InviteInput } from "./staff.schemas";

type StaffRole = Exclude<Role, "participant">;
const active = () => ({ revokedAt: null, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] });

/** Roles and what they grant. Permissions live in code (server/config/permissions.ts), not the database. */
export const permissionMatrix = () => ({
  permissions: PERMISSIONS,
  roles: STAFF_ROLES.map((r) => ({ role: r, ...ROLE_DEFINITIONS[r] })),
});

/* ───────── views ───────── */

async function staffDtos(userIds: Types.ObjectId[]) {
  const [users, grants] = await Promise.all([
    User.find({ _id: { $in: userIds } }).select("name email accountStatus primaryRole lastLoginAt createdAt").sort({ name: 1 }).lean(),
    RoleAssignment.find({ userId: { $in: userIds }, ...active() }).sort({ createdAt: 1 }).lean(),
  ]);
  const [segs, cps] = await Promise.all([
    Segment.find({ _id: { $in: grants.flatMap((g) => g.segmentIds) } }).select("slug").lean(),
    Checkpoint.find({ _id: { $in: grants.flatMap((g) => g.checkpointIds) } }).select("slug").lean(),
  ]);
  const slug = new Map([...segs, ...cps].map((x) => [String(x._id), x.slug]));
  return users.map((u) => ({
    id: String(u._id), name: u.name, email: u.email, accountStatus: u.accountStatus, primaryRole: u.primaryRole, lastLoginAt: u.lastLoginAt, createdAt: u.createdAt,
    assignments: grants.filter((g) => g.userId.equals(u._id)).map((g) => ({
      id: String(g._id), role: g.role, permissions: g.permissions, expiresAt: g.expiresAt, assignedBy: g.assignedBy ? String(g.assignedBy) : null, createdAt: g.createdAt,
      segments: g.segmentIds.map((id) => ({ id: String(id), slug: slug.get(String(id)) ?? "" })),
      checkpoints: g.checkpointIds.map((id) => ({ id: String(id), slug: slug.get(String(id)) ?? "" })),
    })),
  }));
}

export async function listStaff(actorOrNull: Actor | null) {
  requirePermission(actorOrNull, "staff.manage");
  return staffDtos(await RoleAssignment.distinct("userId", active()));
}

export async function getStaff(actorOrNull: Actor | null, userId: string) {
  requirePermission(actorOrNull, "staff.manage");
  if (!Types.ObjectId.isValid(userId)) throw notFound("Staff member");
  const [dto] = await staffDtos([new Types.ObjectId(userId)]);
  if (!dto) throw notFound("Staff member");
  return dto;
}

/* ───────── changes ───────── */

/** Segment or checkpoint references (id or slug) in the current event. Unknown ones are refused, not dropped. */
async function resolve(model: typeof Segment | typeof Checkpoint, refs: string[], what: string, session: ClientSession) {
  if (!refs.length) return [];
  const ev = await currentEvent(session);
  const ids = refs.filter((r) => /^[a-f\d]{24}$/i.test(r));
  const found = await (model as typeof Segment).find({ eventId: ev._id, $or: [{ _id: { $in: ids } }, { slug: { $in: refs } }] }).select("_id slug").session(session).lean();
  const missing = refs.filter((r) => !found.some((f) => String(f._id) === r || f.slug === r));
  if (missing.length) throw invalid(`Unknown ${what}: ${missing.join(", ")}.`);
  return found.map((f) => f._id);
}

/** Scoped roles need a scope: an empty one would silently grant nothing (deny by default). */
async function scopeFor(role: StaffRole, input: Pick<GrantInput, "segments" | "checkpoints">, session: ClientSession) {
  const scope = ROLE_DEFINITIONS[role].scope;
  if (scope === "segment" && !input.segments.length) throw invalid("Choose at least one segment for this role.", [{ path: "segments", message: "required" }]);
  if (scope === "checkpoint" && !input.checkpoints.length) throw invalid("Choose at least one checkpoint for this role.", [{ path: "checkpoints", message: "required" }]);
  return {
    segmentIds: scope === "segment" ? await resolve(Segment, input.segments, "segment", session) : [],
    checkpointIds: scope === "checkpoint" ? await resolve(Checkpoint, input.checkpoints, "checkpoint", session) : [],
  };
}

/**
 * Refuses to leave the event without an active super administrator. Every revocation that touches a
 * superAdmin also writes one shared guard document, so two admins revoking each other at the same
 * time conflict and one transaction retries against the other's result.
 */
async function keepASuperAdmin(revoking: { userId: Types.ObjectId; role: string }[], session: ClientSession) {
  if (!revoking.some((a) => a.role === "superAdmin")) return;
  await Counter.updateOne({ _id: "superAdminGuard" }, { $inc: { seq: 1 } }, { upsert: true, session });
  const left = await RoleAssignment.find({ role: "superAdmin", ...active() }).select("userId").session(session).lean();
  const activeUsers = await User.countDocuments({ _id: { $in: left.map((a) => a.userId) }, accountStatus: "active" }).session(session);
  if (!activeUsers) throw conflict("This would remove the last active super administrator.");
}

/** primaryRole is a display hint (audit, UI): the oldest active assignment, else participant. */
async function syncPrimaryRole(userId: Types.ObjectId, session: ClientSession) {
  const first = await RoleAssignment.findOne({ userId, ...active() }).sort({ createdAt: 1 }).select("role").session(session).lean();
  await User.updateOne({ _id: userId }, { $set: { primaryRole: first?.role ?? "participant" } }, { session });
}

const notSelf = (actor: Actor, userId: string) => {
  if (actor.userId === userId) throw forbidden("You can't change your own access. Ask another administrator.");
};

async function grant(actor: Actor, userId: Types.ObjectId, input: GrantInput, requestId: string, session: ClientSession) {
  assertCanGrant(actor, input.role, input.permissions);
  const scope = await scopeFor(input.role, input, session);
  let revoked: { _id: Types.ObjectId; userId: Types.ObjectId; role: string }[] = [];
  if (input.replace) {
    revoked = await RoleAssignment.find({ userId, ...active() }).select("userId role").session(session).lean();
    // Replacing a privileged role is revoking it, which only a super administrator may do.
    if (revoked.some((a) => a.role === "superAdmin" || a.role === "eventAdmin") && !actor.roles.includes("superAdmin")) throw forbidden("Only a super administrator can change this person's role.");
    await RoleAssignment.updateMany({ _id: { $in: revoked.map((a) => a._id) } }, { $set: { revokedAt: new Date(), revokedBy: actor.userId } }, { session });
  }
  const [a] = await RoleAssignment.create([{ userId, role: input.role, ...scope, permissions: input.permissions, assignedBy: actor.userId, expiresAt: input.expiresAt ? new Date(input.expiresAt) : null }], { session });
  await keepASuperAdmin(revoked, session);
  await syncPrimaryRole(userId, session);
  await audit({
    actorId: actor.userId, actorRole: actor.primaryRole, action: "staff.grant", resourceType: "User", resourceId: String(userId),
    previousState: revoked.length ? { revoked: revoked.map((r) => r.role) } : undefined,
    newState: { assignmentId: String(a._id), role: input.role, segmentIds: scope.segmentIds.map(String), checkpointIds: scope.checkpointIds.map(String), permissions: input.permissions, expiresAt: input.expiresAt ?? null },
    requestId,
  }, session);
}

/**
 * Adds a role to an existing account, or creates the account and emails a one-time activation link.
 * An existing account keeps its password; the invite only adds the role.
 */
export async function inviteStaff(actorOrNull: Actor | null, input: InviteInput, requestId: string) {
  const actor = requirePermission(actorOrNull, "staff.manage");
  assertCanGrant(actor, input.role, input.permissions);
  const userId = await withTransaction(async (session) => {
    const normalizedEmail = normalizeEmail(input.email);
    const existing = await User.findOne({ normalizedEmail }).select("_id").session(session).lean();
    if (existing) {
      notSelf(actor, String(existing._id));
      if (await RoleAssignment.exists({ userId: existing._id, role: input.role, ...active() }).session(session)) throw conflict("This person already has that role.");
    }
    const id = existing?._id ?? (await User.create([{ name: input.name, email: input.email, normalizedEmail, accountStatus: "pendingVerification", primaryRole: input.role }], { session }))[0]._id;
    if (!existing) await issueToken({ _id: id, name: input.name, email: input.email }, "staffInvite", session);
    await grant(actor, id, { ...input, replace: false }, requestId, session);
    return id;
  });
  return getStaff(actor, String(userId));
}

export async function addRole(actorOrNull: Actor | null, userId: string, input: GrantInput, requestId: string) {
  const actor = requirePermission(actorOrNull, "staff.manage");
  notSelf(actor, userId);
  if (!Types.ObjectId.isValid(userId) || !(await User.exists({ _id: userId }))) throw notFound("Staff member");
  await withTransaction((session) => grant(actor, new Types.ObjectId(userId), input, requestId, session));
  return getStaff(actor, userId);
}

export async function revokeRole(actorOrNull: Actor | null, userId: string, assignmentId: string, reason: string | null, requestId: string) {
  const actor = requirePermission(actorOrNull, "staff.manage");
  notSelf(actor, userId);
  if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(assignmentId)) throw notFound("Role assignment");
  await withTransaction(async (session) => {
    const a = await RoleAssignment.findOneAndUpdate({ _id: assignmentId, userId, revokedAt: null }, { $set: { revokedAt: new Date(), revokedBy: actor.userId } }, { session, returnDocument: "before" }).lean();
    if (!a) throw notFound("Role assignment");
    if ((a.role === "superAdmin" || a.role === "eventAdmin") && !actor.roles.includes("superAdmin")) throw forbidden("Only a super administrator can revoke this role.");
    await keepASuperAdmin([a], session);
    await syncPrimaryRole(a.userId, session);
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: "staff.revoke_role", resourceType: "User", resourceId: userId, previousState: { assignmentId, role: a.role }, reason, requestId }, session);
  });
  return getStaff(actor, userId);
}

/** Removes every role and signs the person out everywhere. Their account (and any participant record) stays. */
export async function revokeAccess(actorOrNull: Actor | null, userId: string, reason: string, requestId: string) {
  const actor = requirePermission(actorOrNull, "staff.manage");
  notSelf(actor, userId);
  if (!Types.ObjectId.isValid(userId)) throw notFound("Staff member");
  await withTransaction(async (session) => {
    const all = await RoleAssignment.find({ userId, revokedAt: null }).select("userId role").session(session).lean();
    if (!all.length) throw notFound("Staff member");
    if (all.some((a) => a.role === "superAdmin" || a.role === "eventAdmin") && !actor.roles.includes("superAdmin")) throw forbidden("Only a super administrator can revoke this person's access.");
    await RoleAssignment.updateMany({ _id: { $in: all.map((a) => a._id) } }, { $set: { revokedAt: new Date(), revokedBy: actor.userId } }, { session });
    await keepASuperAdmin(all, session);
    await User.updateOne({ _id: userId }, { $set: { primaryRole: "participant" }, $inc: { sessionVersion: 1 } }, { session });
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: "staff.revoke_access", resourceType: "User", resourceId: userId, previousState: { roles: all.map((a) => a.role) }, reason, requestId }, session);
  });
}
