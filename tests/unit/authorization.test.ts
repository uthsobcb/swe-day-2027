import { describe, expect, it } from "vitest";
import { assertCanGrant, buildGrants, can, requireActiveAccount, requireOwnership, scopeOf } from "@/server/security/authorization";
import type { Actor } from "@/server/security/authentication";
import type { Permission, Role } from "@/server/config/permissions";

function actor(roles: { role: Role; segmentIds?: string[]; checkpointIds?: string[]; permissions?: Permission[] }[], over: Partial<Actor> = {}): Actor {
  return {
    userId: "u1", name: "T", email: "t@example.com", primaryRole: roles[0]?.role ?? "participant", accountStatus: "active", emailVerified: true,
    roles: roles.map((r) => r.role),
    grants: buildGrants(roles.map((r) => ({ segmentIds: [], checkpointIds: [], permissions: [], ...r }))),
    ...over,
  };
}

describe("permission evaluation", () => {
  it("participants hold no staff permissions", () => {
    const a = actor([{ role: "participant" }]);
    expect(can(a, "payment.verify")).toBe(false);
    expect(can(a, "registration.read")).toBe(false);
  });

  it("finance can verify payments but not publish results", () => {
    const a = actor([{ role: "financeManager" }]);
    expect(can(a, "payment.verify")).toBe(true);
    expect(can(a, "result.publish")).toBe(false);
  });

  it("judges are limited to their segments; an empty scope grants nothing", () => {
    const j = actor([{ role: "judge", segmentIds: ["segA"] }]);
    expect(can(j, "evaluation.submit", { segmentId: "segA" })).toBe(true);
    expect(can(j, "evaluation.submit", { segmentId: "segB" })).toBe(false);
    expect(can(j, "evaluation.submit")).toBe(false);
    expect(can(actor([{ role: "judge" }]), "evaluation.submit", { segmentId: "segA" })).toBe(false);
    expect(can(j, "segment.update", { segmentId: "segA" })).toBe(false);
  });

  it("volunteers only operate assigned checkpoints", () => {
    const v = actor([{ role: "checkInVolunteer", checkpointIds: ["main"] }]);
    expect(can(v, "checkpoint.verify", { checkpointId: "main" })).toBe(true);
    expect(can(v, "checkpoint.verify", { checkpointId: "lunch" })).toBe(false);
  });

  it("coordinators manage only assigned segments", () => {
    const c = actor([{ role: "segmentCoordinator", segmentIds: ["s1", "s2"] }]);
    expect(can(c, "submission.review", { segmentId: "s2" })).toBe(true);
    expect(can(c, "submission.review", { segmentId: "s3" })).toBe(false);
    expect(scopeOf(c, "submission.review", "segmentIds")).toEqual(["s1", "s2"]);
    expect(scopeOf(actor([{ role: "eventAdmin" }]), "submission.review", "segmentIds")).toBe("all");
  });

  it("unverified accounts cannot use staff permissions", () => {
    const a = actor([{ role: "eventAdmin" }], { accountStatus: "pendingVerification" });
    expect(() => requireActiveAccount(a)).toThrow(/verify/);
  });

  it("ownership mismatches look like not-found (no IDOR oracle)", () => {
    const a = actor([{ role: "participant" }]);
    expect(() => requireOwnership(a, "someone-else", "Ticket")).toThrow(/Ticket not found/);
    expect(requireOwnership(a, "u1")).toBe(a);
  });
});

describe("privilege escalation", () => {
  it("an event admin cannot grant super admin (and lacks staff.manage by default)", () => {
    const admin = actor([{ role: "eventAdmin", permissions: ["staff.manage"] }]);
    expect(() => assertCanGrant(admin, "superAdmin")).toThrow(/super administrator/);
    expect(() => assertCanGrant(actor([{ role: "eventAdmin" }]), "judge")).toThrow();
  });

  it("staff cannot grant permissions they do not hold", () => {
    const rm = actor([{ role: "registrationManager", permissions: ["staff.manage"] }]);
    expect(() => assertCanGrant(rm, "financeManager")).toThrow(/payment.verify/);
    expect(() => assertCanGrant(rm, "registrationManager")).not.toThrow();
  });

  it("a super admin can grant any role", () => {
    expect(() => assertCanGrant(actor([{ role: "superAdmin" }]), "superAdmin")).not.toThrow();
  });
});
