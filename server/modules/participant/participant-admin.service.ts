import "server-only";
import { Types } from "mongoose";
import { withTransaction } from "@/server/database/transaction";
import { Participant } from "@/server/models/participant.model";
import { RoleAssignment } from "@/server/models/role-assignment.model";
import { User } from "@/server/models/user.model";
import { audit } from "@/server/modules/audit/audit.service";
import { registerForSegment } from "@/server/modules/registration/registration.service";
import type { Actor } from "@/server/security/authentication";
import { requirePermission } from "@/server/security/authorization";
import { conflict, forbidden, notFound } from "@/server/utils/errors";

async function loadParticipant(actorOrNull: Actor | null, id: string) {
  const actor = requirePermission(actorOrNull, "participant.update");
  if (!Types.ObjectId.isValid(id)) throw notFound("Participant");
  const p = await Participant.findById(id).select("userId fullName").lean();
  if (!p) throw notFound("Participant");
  return { actor, p };
}

/**
 * Suspends or reactivates a participant's account. Suspension ends every session at once.
 * Staff accounts are managed on the staff page, so this can't be used to lock out an administrator.
 */
export async function setAccountStatus(actorOrNull: Actor | null, id: string, status: "suspended" | "active", reason: string, requestId: string) {
  const { actor, p } = await loadParticipant(actorOrNull, id);
  if (String(p.userId) === actor.userId) throw forbidden("You can't change your own account status.");
  if (await RoleAssignment.exists({ userId: p.userId, revokedAt: null })) throw forbidden("This person has staff roles. Manage their access on the staff page.");
  await withTransaction(async (session) => {
    const user = await User.findById(p.userId).select("accountStatus emailVerifiedAt").session(session).lean();
    if (!user) throw notFound("Account");
    const next = status === "suspended" ? "suspended" : user.emailVerifiedAt ? "active" : "pendingVerification";
    if (status === "suspended" ? user.accountStatus === "suspended" : user.accountStatus !== "suspended") throw conflict(`The account is already ${status === "suspended" ? "suspended" : "active"}.`);
    await User.updateOne({ _id: p.userId, accountStatus: user.accountStatus }, { $set: { accountStatus: next }, ...(status === "suspended" ? { $inc: { sessionVersion: 1 } } : {}) }, { session });
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: status === "suspended" ? "account.suspend" : "account.reactivate", resourceType: "User", resourceId: String(p.userId), previousState: { accountStatus: user.accountStatus }, newState: { accountStatus: next }, reason, requestId }, session);
  });
}

export async function addParticipantNote(actorOrNull: Actor | null, id: string, text: string, requestId: string) {
  const { actor } = await loadParticipant(actorOrNull, id);
  await withTransaction(async (session) => {
    await Participant.updateOne({ _id: id }, { $push: { staffNotes: { $each: [{ at: new Date(), by: actor.userId, text }], $slice: -200 } } }, { session });
    // The note text stays out of the audit log; only the fact that one was added.
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: "participant.note", resourceType: "Participant", resourceId: id, requestId }, session);
  });
}

/** Registers the participant for a segment through the normal path: eligibility, window and capacity all apply. */
export async function assignSegment(actorOrNull: Actor | null, id: string, slug: string, requestId: string) {
  const { actor } = await loadParticipant(actorOrNull, id);
  await withTransaction((session) => registerForSegment(id, slug, { userId: actor.userId, role: actor.primaryRole, requestId }, session));
}
