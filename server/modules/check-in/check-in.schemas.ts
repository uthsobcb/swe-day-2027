import { z } from "zod";
import { CHECKPOINT_TYPES } from "@/server/models/checkpoint.model";

const credential = z.string().trim().min(1).max(200);
const checkpoint = z.string().trim().min(1).max(64);
export const verifySchema = z.strictObject({ credential, checkpoint });
export const confirmSchema = z.strictObject({
  credential,
  checkpoint,
  /** Client-generated per tap; replays return the original record. */
  idempotencyKey: z.string().regex(/^[\w-]{16,64}$/),
  deviceReference: z.string().trim().max(64).optional(),
});

const date = z.coerce.date().nullable();
export const checkpointCreateSchema = z
  .strictObject({
    name: z.string().trim().min(2).max(120),
    slug: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,40}$/),
    type: z.enum(CHECKPOINT_TYPES),
    location: z.string().trim().max(160).default(""),
    segmentSlug: z.string().trim().max(80).nullable().default(null),
    resourceType: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,40}$/).nullable().default(null),
    categories: z.array(z.string().max(40)).max(10).default([]),
    opensAt: date.default(null),
    closesAt: date.default(null),
    allowMultipleUses: z.boolean().default(false),
    maximumUses: z.number().int().min(1).max(100).nullable().default(null),
    status: z.enum(["active", "inactive"]).default("active"),
  })
  .refine((v) => v.type !== "resource" || !!v.resourceType, { path: ["resourceType"], message: "required for a resource checkpoint" })
  .refine((v) => !v.opensAt || !v.closesAt || v.opensAt < v.closesAt, { path: ["closesAt"], message: "must be after opensAt" });

/** slug, type and resourceType are fixed once created: history and entitlements depend on them. */
export const checkpointUpdateSchema = z
  .strictObject({
    name: z.string().trim().min(2).max(120),
    location: z.string().trim().max(160),
    categories: z.array(z.string().max(40)).max(10),
    opensAt: date,
    closesAt: date,
    allowMultipleUses: z.boolean(),
    maximumUses: z.number().int().min(1).max(100).nullable(),
    status: z.enum(["active", "inactive"]),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update.");
