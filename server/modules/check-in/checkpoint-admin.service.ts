import "server-only";
import { Types } from "mongoose";
import { z } from "zod";
import { Checkpoint, Segment } from "@/server/models";
import { audit } from "@/server/modules/audit/audit.service";
import { currentEvent } from "@/server/modules/event/event.service";
import type { ActorRef } from "@/server/modules/registration/registration.service";
import { badRequest, notFound } from "@/server/utils/errors";
import type { checkpointCreateSchema, checkpointUpdateSchema } from "./check-in.schemas";

export async function listCheckpointsAdmin() {
  const ev = await currentEvent();
  return Checkpoint.find({ eventId: ev._id }).sort({ createdAt: 1 }).lean();
}

export async function createCheckpoint(input: z.infer<typeof checkpointCreateSchema>, actor: ActorRef) {
  const ev = await currentEvent();
  const { segmentSlug, categories, ...rest } = input;
  let segmentId: Types.ObjectId | null = null;
  if (segmentSlug) {
    const seg = await Segment.findOne({ eventId: ev._id, slug: segmentSlug }).select("_id").lean();
    if (!seg) throw badRequest("Unknown segment.", [{ path: "segmentSlug", message: "not found" }]);
    segmentId = seg._id;
  }
  const doc = await Checkpoint.create({ ...rest, eventId: ev._id, segmentId, resourceType: rest.type === "resource" ? rest.resourceType : null, eligibilityRules: { categories } });
  await audit({ actorId: actor.userId, actorRole: actor.role, action: "checkpoint.create", resourceType: "Checkpoint", resourceId: String(doc._id), newState: input, requestId: actor.requestId });
  return doc.toObject();
}

export async function updateCheckpoint(id: string, input: z.infer<typeof checkpointUpdateSchema>, actor: ActorRef) {
  if (!Types.ObjectId.isValid(id)) throw notFound("Checkpoint");
  const { categories, ...rest } = input;
  const set: Record<string, unknown> = { ...rest, ...(categories ? { "eligibilityRules.categories": categories } : {}) };
  const prev = await Checkpoint.findById(id).lean();
  if (!prev) throw notFound("Checkpoint");
  const opensAt = rest.opensAt !== undefined ? rest.opensAt : prev.opensAt;
  const closesAt = rest.closesAt !== undefined ? rest.closesAt : prev.closesAt;
  if (opensAt && closesAt && opensAt >= closesAt) throw badRequest("closesAt must be after opensAt.", [{ path: "closesAt", message: "must be after opensAt" }]);
  const next = await Checkpoint.findByIdAndUpdate(id, { $set: set }, { runValidators: true, returnDocument: "after" }).lean();
  if (!next) throw notFound("Checkpoint");
  await audit({ actorId: actor.userId, actorRole: actor.role, action: "checkpoint.update", resourceType: "Checkpoint", resourceId: id, previousState: prev, newState: input, requestId: actor.requestId });
  return next;
}
