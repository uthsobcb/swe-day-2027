import { ROLE_DEFINITIONS, type Permission, type Role } from "@/server/config/permissions";
import { AppError, forbidden, unauthenticated } from "@/server/utils/errors";
import type { Actor } from "./authentication";

/** A permission, plus the segments/checkpoints it is limited to (null = unrestricted). */
export type Grant = { permission: Permission; segmentIds: string[] | null; checkpointIds: string[] | null };

export function buildGrants(assignments: { role: Role; segmentIds: string[]; checkpointIds: string[]; permissions: Permission[] }[]): Grant[] {
  return assignments.flatMap((a) => {
    const def = ROLE_DEFINITIONS[a.role];
    const perms = new Set<Permission>([...def.permissions, ...a.permissions]);
    return [...perms].map((permission) => ({
      permission,
      segmentIds: def.scope === "segment" ? a.segmentIds : null,
      checkpointIds: def.scope === "checkpoint" ? a.checkpointIds : null,
    }));
  });
}

export type ScopeContext = { segmentId?: string; checkpointId?: string };

/** Deny by default: a scoped grant only matches when the requested resource is inside its scope. */
export function can(actor: Pick<Actor, "grants"> | null, permission: Permission, ctx: ScopeContext = {}): boolean {
  if (!actor) return false;
  return actor.grants.some(
    (g) =>
      g.permission === permission &&
      (g.segmentIds === null || (!!ctx.segmentId && g.segmentIds.includes(ctx.segmentId))) &&
      (g.checkpointIds === null || (!!ctx.checkpointId && g.checkpointIds.includes(ctx.checkpointId))),
  );
}

/** For list endpoints: "all", or the exact segment/checkpoint ids the actor may see for this permission. */
export function scopeOf(actor: Pick<Actor, "grants">, permission: Permission, kind: "segmentIds" | "checkpointIds"): "all" | string[] {
  const gs = actor.grants.filter((g) => g.permission === permission);
  if (gs.some((g) => g[kind] === null && (kind === "segmentIds" ? g.checkpointIds === null : g.segmentIds === null))) return "all";
  return [...new Set(gs.flatMap((g) => g[kind] ?? []))];
}

export function permissionsOf(actor: Pick<Actor, "grants">): Permission[] {
  return [...new Set(actor.grants.map((g) => g.permission))];
}

/* ───────── guards: throw AppError, return the narrowed actor ───────── */

export function requireAuth(actor: Actor | null): Actor {
  if (!actor) throw unauthenticated();
  return actor;
}

export function requireActiveAccount(actor: Actor | null): Actor {
  const a = requireAuth(actor);
  if (a.accountStatus !== "active") throw new AppError("ACCOUNT_INACTIVE", "Please verify your email address to continue.");
  return a;
}

export function requirePermission(actor: Actor | null, permission: Permission, ctx: ScopeContext = {}): Actor {
  const a = requireActiveAccount(actor);
  if (!can(a, permission, ctx)) throw forbidden();
  return a;
}

export const requireSegmentAccess = (actor: Actor | null, segmentId: string, permission: Permission) =>
  requirePermission(actor, permission, { segmentId });

export const requireCheckpointAccess = (actor: Actor | null, checkpointId: string, permission: Permission = "checkpoint.verify") =>
  requirePermission(actor, permission, { checkpointId });

/**
 * Ownership check for participant-owned resources. Returns 404 rather than 403 so the existence
 * of other people's records is not revealed (IDOR).
 */
export function requireOwnership(actor: Actor | null, ownerUserId: string | { toString(): string } | null | undefined, what = "Resource"): Actor {
  const a = requireAuth(actor);
  if (!ownerUserId || String(ownerUserId) !== a.userId) throw new AppError("NOT_FOUND", `${what} not found.`);
  return a;
}

/** Staff can only grant what they hold themselves; superAdmin/eventAdmin are granted by superAdmin only. */
export function assertCanGrant(actor: Actor, role: Role, extra: Permission[] = []) {
  requirePermission(actor, "staff.manage");
  const isSuper = actor.roles.includes("superAdmin");
  if (!isSuper && (role === "superAdmin" || role === "eventAdmin")) throw forbidden("Only a super administrator can grant this role.");
  const held = new Set(permissionsOf(actor));
  const wanted = [...ROLE_DEFINITIONS[role].permissions, ...extra];
  const missing = wanted.filter((p) => !held.has(p));
  if (!isSuper && missing.length) throw forbidden(`You cannot grant permissions you do not hold: ${missing.join(", ")}.`);
}
