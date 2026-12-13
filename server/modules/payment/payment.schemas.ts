import { z } from "zod";

export const decisionSchema = z.strictObject({ reason: z.string().trim().min(3).max(500).nullable().default(null) });
export const evidenceSchema = z.strictObject({
  method: z.string().trim().min(2).max(40),
  transactionId: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{6,40}$/, "Enter the transaction ID exactly as your receipt shows it."),
});
