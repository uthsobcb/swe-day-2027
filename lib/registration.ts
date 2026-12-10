import { z } from "zod";
import { event } from "@/config/event";

const phone = /^(\+?88)?01[3-9]\d{8}$/;

export const personalSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name"),
  studentId: z.string().trim().min(3, "Enter your student ID"),
  university: z.string().trim().min(2, "Enter your university"),
  department: z.string().trim().min(2, "Enter your department"),
  batch: z.string().trim().min(1, "Enter your batch"),
  email: z.email("Enter a valid email address"),
  phone: z.string().trim().regex(phone, "Enter a valid Bangladeshi mobile number (e.g. 01XXXXXXXXX)"),
});

export const participationSchema = z.object({
  segments: z.array(z.string()).min(1, "Pick at least one segment"),
});

export const extraSchema = z.object({
  teamName: z.string().trim().optional(),
  teamMembers: z.array(z.object({ name: z.string().trim().min(2, "Enter a name"), studentId: z.string().trim().min(3, "Enter an ID") })),
  tshirt: z.enum(["", "XS", "S", "M", "L", "XL", "XXL"]),
  dietary: z.string().trim().max(300).optional(),
  accessibility: z.string().trim().max(500).optional(),
});

export const reviewSchema = z.object({
  terms: z.literal(true, "You need to accept the terms"),
  privacy: z.literal(true, "You need to acknowledge the privacy policy"),
});

export const registrationSchema = z.object({ ...personalSchema.shape, ...participationSchema.shape, ...extraSchema.shape, ...reviewSchema.shape });
export type Registration = z.infer<typeof registrationSchema>;

export const stepFields: (keyof Registration)[][] = [
  ["fullName", "studentId", "university", "department", "batch", "email", "phone"],
  ["segments"],
  ["teamName", "teamMembers", "tshirt", "dietary", "accessibility"],
  ["terms", "privacy"],
];

export type SubmitResult = { ok: true; referenceId: string } | { ok: false; demo: boolean; message: string };

/** Sends to the configured backend. Without one (demo mode) nothing leaves the browser. */
export async function submitRegistration(data: Registration): Promise<SubmitResult> {
  if (!event.registration.endpoint) {
    return { ok: false, demo: true, message: "Registration isn't open yet. This is a preview, and nothing has been submitted or saved." };
  }
  try {
    const res = await fetch(event.registration.endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    if (!res.ok) return { ok: false, demo: false, message: `Submission failed (${res.status}). Please try again.` };
    const body = (await res.json()) as { referenceId?: string };
    if (!body.referenceId) return { ok: false, demo: false, message: "The server didn't return a reference ID. Please contact the organizers." };
    return { ok: true, referenceId: body.referenceId };
  } catch {
    return { ok: false, demo: false, message: "Network error. Check your connection and try again." };
  }
}
