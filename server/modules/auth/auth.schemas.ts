import { evidenceSchema } from "@/server/modules/payment/payment.schemas";
import { z } from "zod";
import { TSHIRT_SIZES } from "@/server/models/participant.model";

/** Matches the frontend's checkPassword: 8+ chars. Capped so hashing can't be abused for DoS. */
export const password = z.string().min(8, "Use at least 8 characters").max(128, "Use at most 128 characters");
export const email = z.email("Enter a valid email address").max(254);
export const token = z.string().min(20).max(200);

const text = (max: number) => z.string().trim().max(max);

export const participantProfile = z.strictObject({
  fullName: text(120).min(2),
  studentId: text(40).optional(),
  university: text(160).min(2),
  department: text(120).optional(),
  batch: text(20).optional(),
  phone: z.string().trim().regex(/^(?:\+?88)?01[3-9]\d{8}$/, "Enter a valid Bangladeshi mobile number").optional().or(z.literal("")),
  participantCategory: z.enum(["student", "faculty", "alumni", "guest", "externalParticipant"]),
  tShirtSize: z.enum(TSHIRT_SIZES).nullable().optional(),
  dietaryPreference: text(200).optional(),
  accessibilityRequirements: text(500).optional(),
});
export type ParticipantProfileInput = z.infer<typeof participantProfile>;

export const registerSchema = z.strictObject({
  name: text(120).min(2),
  email,
  /** Omit for passwordless sign-up: the verification email then sets the password. */
  password: password.optional(),
  participant: participantProfile.optional(),
  /** Segment slugs. When given (requires `participant`), the event registration is created and submitted too. */
  segments: z.array(z.string().regex(/^[a-z0-9-]{2,60}$/)).max(20).optional(),
  /** Optional: a transfer already made, recorded for finance staff to verify. Never marks anything paid. */
  payment: evidenceSchema.optional(),
}).refine((v) => !v.segments || v.participant, { path: ["segments"], message: "A participant profile is required to register for segments" })
  .refine((v) => !v.payment || v.segments, { path: ["payment"], message: "Payment details need a registration" });
export type RegisterInput = z.infer<typeof registerSchema>;

export const tokenSchema = z.strictObject({ token });
export const emailSchema = z.strictObject({ email });
export const resetPasswordSchema = z.strictObject({ token, password });
export const changePasswordSchema = z.strictObject({ currentPassword: z.string().min(1).max(256), newPassword: password });
