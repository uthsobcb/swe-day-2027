import { z } from "zod";
import { AUDIENCES } from "@/server/models/announcement.model";

export const announcementSchema = z.strictObject({
  title: z.string().trim().min(3).max(160),
  message: z.string().trim().min(1).max(5000),
  priority: z.enum(["normal", "important", "urgent"]).default("normal"),
  audience: z.enum(AUDIENCES),
  segment: z.string().max(80).nullable().default(null),
  pinned: z.boolean().default(false),
  expiresAt: z.iso.datetime({ offset: true }).nullable().default(null),
});
export const announcementActionSchema = z.strictObject({ at: z.iso.datetime({ offset: true }).nullable().default(null) });
export const audienceQuery = z.object({ audience: z.enum(AUDIENCES), segment: z.string().max(80).optional() });
export const listQuery = z.object({ limit: z.coerce.number().int().min(1).max(100).default(30), before: z.string().optional(), unread: z.enum(["true", "false"]).optional() });
export const readAllSchema = z.strictObject({ ids: z.array(z.string()).max(500).optional() });
