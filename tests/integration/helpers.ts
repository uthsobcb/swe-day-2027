import { Types } from "mongoose";
import type { Role } from "@/server/config/permissions";
import { buildGrants } from "@/server/security/authorization";
import type { Actor } from "@/server/security/authentication";

/** An authenticated caller. Staff roles take an optional segment scope. */
export function actor(userId: string | Types.ObjectId = new Types.ObjectId(), roles: { role: Role; segmentIds?: string[] }[] = []): Actor {
  return {
    userId: String(userId), name: "Tester", email: "t@example.com", primaryRole: roles[0]?.role ?? "participant", accountStatus: "active", emailVerified: true,
    roles: roles.map((r) => r.role), grants: buildGrants(roles.map((r) => ({ role: r.role, segmentIds: r.segmentIds ?? [], checkpointIds: [], permissions: [] }))),
  };
}

export const ref = (userId: string | Types.ObjectId) => ({ userId: String(userId), role: "participant", requestId: "req_test" });
