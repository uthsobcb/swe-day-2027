import { z } from "zod";
import { FIELD_TYPES } from "@/server/models/submission-form.model";
import type { ErrorDetail } from "@/server/utils/errors";

/** Pure rules for forms and answers. No DB access, so unit tests import them directly. */

export type FormField = z.infer<typeof fieldSchema>;

const LAYOUT = new Set(["heading", "instructions"]);
const FILES = new Set(["file", "image", "files"]);
const CHOICE = new Set(["select", "radio", "checkboxes"]);
const MAX_LENGTH: Record<string, number> = { short_text: 300, email: 254, url: 2048, video_url: 2048, repo_url: 2048, long_text: 10_000, rich_text: 20_000 };
const URL_RE = /^https?:\/\/\S+\.\S+$/;
const REPO_RE = /^https?:\/\/(www\.)?(github\.com|gitlab\.com|bitbucket\.org)\//i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isInputField = (f: { type: string }) => !LAYOUT.has(f.type);
export const isFileField = (f: { type: string }) => FILES.has(f.type);

const fieldSchema = z.strictObject({
  id: z.string().regex(/^[\w-]{1,64}$/, "letters, digits, - and _ only"),
  type: z.enum(FIELD_TYPES),
  label: z.string().trim().min(1).max(200),
  description: z.string().max(1000).optional(),
  placeholder: z.string().max(200).optional(),
  required: z.boolean().default(false),
  options: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
  accept: z.array(z.string().max(50)).max(20).optional(),
  maxSizeMB: z.number().positive().max(100).optional(),
  showIf: z.strictObject({ fieldId: z.string(), equals: z.string().max(100) }).optional(),
});

/** An admin's draft form. Structural rules only; publishing adds its own checks. */
export const formDraftSchema = z.strictObject({
  fields: z.array(fieldSchema).max(60).superRefine((fields, ctx) => {
    const seen = new Set<string>();
    fields.forEach((f, i) => {
      if (seen.has(f.id)) ctx.addIssue({ code: "custom", path: [i, "id"], message: "duplicate field id" });
      if (CHOICE.has(f.type) && !f.options?.length) ctx.addIssue({ code: "custom", path: [i, "options"], message: "choice fields need options" });
      // Conditions may only point at an earlier input field, so a form can never loop.
      if (f.showIf && !fields.slice(0, i).some((p) => p.id === f.showIf!.fieldId && isInputField(p))) {
        ctx.addIssue({ code: "custom", path: [i, "showIf"], message: "must refer to an earlier input field" });
      }
      seen.add(f.id);
    });
  }),
});

/** Reasons a form cannot be published (empty = publishable). */
export function publishProblems(fields: FormField[], uploadsEnabled: boolean): ErrorDetail[] {
  const out: ErrorDetail[] = [];
  if (!fields.some(isInputField)) out.push({ path: "fields", message: "Add at least one input field before publishing." });
  if (!uploadsEnabled) {
    for (const f of fields.filter(isFileField)) out.push({ path: f.id, message: `"${f.label}" needs file storage, which isn't enabled. Use a link field instead.` });
  }
  return out;
}

const isEmpty = (v: unknown) => v == null || v === "" || v === false || (Array.isArray(v) && v.length === 0);
const visible = (f: FormField, answers: Record<string, unknown>) => !f.showIf || String(answers[f.showIf.fieldId] ?? "") === f.showIf.equals;

function typeProblem(f: FormField, v: unknown): string | null {
  if (FILES.has(f.type)) return "File uploads aren't available yet.";
  switch (f.type) {
    case "number":
      return (typeof v === "number" || typeof v === "string") && v !== "" && Number.isFinite(Number(v)) ? null : "Enter a number.";
    case "acknowledgement":
      return typeof v === "boolean" ? null : "Expected a confirmation.";
    case "checkboxes":
      return Array.isArray(v) && v.every((x) => typeof x === "string" && f.options!.includes(x)) && new Set(v).size === v.length ? null : "Choose from the listed options.";
    case "select":
    case "radio":
      return typeof v === "string" && f.options!.includes(v) ? null : "Choose one of the listed options.";
    case "date":
      return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? null : "Enter a date (YYYY-MM-DD).";
  }
  if (typeof v !== "string") return "Expected text.";
  if (v.length > MAX_LENGTH[f.type]) return `Keep this under ${MAX_LENGTH[f.type]} characters.`;
  if ((f.type === "url" || f.type === "video_url" || f.type === "repo_url") && !URL_RE.test(v)) return "Enter a full URL starting with https://";
  if (f.type === "repo_url" && !REPO_RE.test(v)) return "Use a GitHub, GitLab or Bitbucket repository URL.";
  if (f.type === "email" && !EMAIL_RE.test(v)) return "Enter a valid email address.";
  return null;
}

/**
 * Checks answers against a published form. Drafts (`complete: false`) may leave required fields
 * empty; a submission may not. Unknown keys are always refused.
 */
export function answerProblems(fields: FormField[], answers: Record<string, unknown>, opts: { complete: boolean }): ErrorDetail[] {
  const inputs = new Map(fields.filter(isInputField).map((f) => [f.id, f]));
  const out: ErrorDetail[] = [];
  for (const key of Object.keys(answers)) if (!inputs.has(key)) out.push({ path: key, message: "This field is not on the form." });
  for (const f of inputs.values()) {
    const v = answers[f.id];
    if (isEmpty(v)) {
      if (opts.complete && f.required && visible(f, answers)) out.push({ path: f.id, message: f.type === "acknowledgement" ? `Please confirm "${f.label}".` : `"${f.label}" is required.` });
      continue;
    }
    const p = typeProblem(f, v);
    if (p) out.push({ path: f.id, message: p });
  }
  return out;
}
