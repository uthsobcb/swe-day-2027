import { z } from "zod";

const phone = /^(\+?88)?01[3-9]\d{8}$/;
export const categories = ["Student", "Faculty", "Alumni", "Guest"] as const;

export const personalSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name"),
  category: z.enum(categories, "Choose a participant category"),
  studentId: z.string().trim(),
  university: z.string().trim().min(2, "Enter your university or organization"),
  department: z.string().trim().min(2, "Enter your department"),
  batch: z.string().trim(),
  email: z.email("Enter a valid email address"),
  phone: z.string().trim().regex(phone, "Enter a valid Bangladeshi mobile number (e.g. 01XXXXXXXXX)"),
});

export const participationSchema = z.object({
  /** Competitions only: the server adds the free segments to every registration. */
  segments: z.array(z.string()),
});

export const extraSchema = z.object({
  tshirt: z.enum(["", "XS", "S", "M", "L", "XL", "XXL"]),
  dietary: z.string().trim().max(300),
  accessibility: z.string().trim().max(500),
});

/** Passwords are validated in the browser and then discarded: the demo never stores them. */
export const accountSchema = z.object({
  authMethod: z.enum(["password", "passwordless"]),
  password: z.string(),
  confirm: z.string(),
});

export const reviewSchema = z.object({
  terms: z.literal(true, "You need to accept the terms"),
  privacy: z.literal(true, "You need to acknowledge the privacy policy"),
  simulatePayment: z.boolean(),
  /** Optional "pay now": a transaction ID needs a method; a method alone means pay later. */
  payMethod: z.string(),
  payTxn: z.string().trim(),
});

export const registrationSchema = z.object({ ...personalSchema.shape, ...participationSchema.shape, ...extraSchema.shape, ...accountSchema.shape, ...reviewSchema.shape });
export type Registration = z.infer<typeof registrationSchema>;

export const stepFields: (keyof Registration)[][] = [
  ["fullName", "category", "studentId", "university", "department", "batch", "email", "phone"],
  ["segments"],
  ["tshirt", "dietary", "accessibility"],
  ["authMethod", "password", "confirm"],
  ["terms", "privacy", "simulatePayment", "payMethod", "payTxn"],
];

/** Cross-field rules zod object refinements would skip while other steps are still incomplete. */
export function stepIssues(step: number, v: Registration): { field: keyof Registration; message: string }[] {
  const out: { field: keyof Registration; message: string }[] = [];
  if (step === 0) {
    if ((v.category === "Student" || v.category === "Faculty") && v.studentId.trim().length < 3) out.push({ field: "studentId", message: v.category === "Student" ? "Enter your student ID" : "Enter your staff ID" });
    if (v.category === "Student" && !v.batch.trim()) out.push({ field: "batch", message: "Enter your batch" });
  }
  if (step === 3 && v.authMethod === "password") {
    if (v.password.length < 8) out.push({ field: "password", message: "Use at least 8 characters" });
    else if (v.password !== v.confirm) out.push({ field: "confirm", message: "Passwords don't match" });
  }
  // A method without a transaction ID means they only looked at the number: they pay later.
  if (step === 4 && v.payTxn) {
    if (!v.payMethod) out.push({ field: "payMethod", message: "Choose how you paid" });
    if (!/^[A-Z0-9-]{6,40}$/.test(v.payTxn.toUpperCase())) out.push({ field: "payTxn", message: "Enter the transaction ID exactly as your receipt shows it" });
  }
  return out;
}
