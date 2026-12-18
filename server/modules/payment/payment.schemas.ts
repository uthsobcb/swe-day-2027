import { z } from "zod";

export const decisionSchema = z.strictObject({ reason: z.string().trim().min(3).max(500).nullable().default(null) });
export const evidenceSchema = z.strictObject({
  method: z.string().trim().min(2).max(40),
  transactionId: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{6,40}$/, "Enter the transaction ID exactly as your receipt shows it."),
});

export const paymentAccountSchema = z.strictObject({
  key: z.string().regex(/^[a-z0-9-]{1,40}$/),
  provider: z.string().trim().min(2).max(30),
  accountType: z.enum(["personal", "merchant", "agent", "bank"]),
  accountNumber: z.string().trim().regex(/^[0-9A-Za-z +-]{5,40}$/, "Use digits, letters, spaces or dashes (5–40)."),
  accountName: z.string().trim().max(80).default(""),
  instructions: z.string().trim().max(500).default(""),
  /** Text inside the account's Bangla QR (EMVCo format: starts 000201, ends with a 6304 checksum). Drawn as a QR for payers. */
  qrPayload: z.string().trim().max(600).regex(/^(000201[\x20-\x7e]+6304[0-9A-F]{4})?$/, "Paste the full text of a Bangla QR code.").default(""),
  active: z.boolean().default(true),
});
export const paymentAccountsSchema = z.strictObject({
  /** Whether registrations owe the configured fee. Off: nobody is asked to pay. */
  paymentRequired: z.boolean(),
  accounts: z.array(paymentAccountSchema).max(10).refine((a) => new Set(a.map((x) => x.key)).size === a.length, "Each account needs a unique key."),
});
export type PaymentAccountInput = z.infer<typeof paymentAccountSchema>;
