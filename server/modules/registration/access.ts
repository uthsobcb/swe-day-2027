import "server-only";
import { Types } from "mongoose";
import { Participant } from "@/server/models/participant.model";
import { Registration } from "@/server/models/registration.model";
import type { Actor } from "@/server/security/authentication";
import { can, requireAuth } from "@/server/security/authorization";
import { notFound } from "@/server/utils/errors";

/**
 * Loads a registration the caller may see: their own, or any with registration.read.
 * `ownerOnly` is for participant actions (submit, cancel, edit) that staff use admin routes for.
 * Anything else is reported as not found (no IDOR oracle).
 */
export async function loadRegistrationFor(actorOrNull: Actor | null, id: string, opts: { ownerOnly?: boolean } = {}) {
  const actor = requireAuth(actorOrNull);
  if (!Types.ObjectId.isValid(id)) throw notFound("Registration");
  const reg = await Registration.findById(id).select("-__v -holdsSeat").lean();
  if (!reg) throw notFound("Registration");
  const owner = await Participant.exists({ _id: reg.participantId, userId: actor.userId });
  if (!owner && (opts.ownerOnly || !can(actor, "registration.read"))) throw notFound("Registration");
  return { actor, reg, isOwner: !!owner };
}
