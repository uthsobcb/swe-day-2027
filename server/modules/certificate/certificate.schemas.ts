import { z } from "zod";
import { CERTIFICATE_TYPES } from "@/server/models/certificate.model";

export const generateSchema = z.strictObject({ type: z.enum(CERTIFICATE_TYPES), segment: z.string().max(80).nullable().default(null) });
export const certificateStatusSchema = z.strictObject({ ids: z.array(z.string()).min(1).max(500), status: z.enum(["approved", "issued", "revoked"]), reason: z.string().trim().max(500).nullable().default(null) });
