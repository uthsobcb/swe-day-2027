"use client";

/**
 * Renders a SubmissionField[] schema. The SAME component powers participant submission
 * forms and the admin form-builder preview, so what admins publish is what participants see.
 * Files are validated locally and stored as metadata only (no upload in the demo).
 */
import { useId } from "react";
import { FileUp, Info, X } from "lucide-react";
import type { AnswerValue, Attachment, SubmissionField } from "@/types/platform";
import { Field, inputCls } from "@/components/ui/app-kit";
import { cn } from "@/lib/accent";
import { fmtBytes } from "@/lib/platform-utils";

export const isLayoutField = (f: SubmissionField) => f.type === "heading" || f.type === "instructions";
export const isVisible = (f: SubmissionField, answers: Record<string, AnswerValue>) => !f.showIf || String(answers[f.showIf.fieldId] ?? "") === f.showIf.equals;
const isEmpty = (v: AnswerValue | undefined) => v == null || v === "" || v === false || (Array.isArray(v) && v.length === 0);

export function validateAnswers(fields: SubmissionField[], answers: Record<string, AnswerValue>) {
  const errors: Record<string, string> = {};
  for (const f of fields) {
    if (isLayoutField(f) || !isVisible(f, answers)) continue;
    const v = answers[f.id];
    if (f.required && isEmpty(v)) {
      errors[f.id] = f.type === "acknowledgement" ? "Please confirm to continue." : "This field is required.";
      continue;
    }
    if (isEmpty(v)) continue;
    if ((f.type === "url" || f.type === "video_url" || f.type === "repo_url") && !/^https?:\/\/\S+\.\S+/.test(String(v))) errors[f.id] = "Enter a full URL starting with https://";
    if (f.type === "repo_url" && !errors[f.id] && !/github\.com|gitlab\.com|bitbucket\.org/.test(String(v))) errors[f.id] = "Use a GitHub, GitLab or Bitbucket repository URL.";
    if (f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v))) errors[f.id] = "Enter a valid email address.";
    if (f.type === "number" && Number.isNaN(Number(v))) errors[f.id] = "Enter a number.";
  }
  return errors;
}

/** Local file validation against field.accept / maxSizeMB. Returns an error message or null. */
export function checkFile(f: SubmissionField, file: File) {
  if (f.maxSizeMB && file.size > f.maxSizeMB * 1e6) return `${file.name} is ${fmtBytes(file.size)}. Max ${f.maxSizeMB} MB.`;
  if (f.accept?.length) {
    const ok = f.accept.some((a) => (a.endsWith("/*") ? file.type.startsWith(a.slice(0, -1)) : a.startsWith(".") ? file.name.toLowerCase().endsWith(a) : file.type === a));
    if (!ok) return `${file.name}: allowed types are ${f.accept.join(", ")}.`;
  }
  return null;
}

type Props = {
  fields: SubmissionField[];
  answers: Record<string, AnswerValue>;
  onChange: (id: string, v: AnswerValue) => void;
  errors?: Record<string, string>;
  disabled?: boolean;
  onFileError?: (msg: string) => void;
};

export function FormRenderer({ fields, answers, onChange, errors = {}, disabled, onFileError }: Props) {
  const uid = useId();
  return (
    <div className="space-y-5">
      {fields.filter((f) => isVisible(f, answers)).map((f) => {
        const id = `${uid}-${f.id}`;
        const err = errors[f.id];
        const aria = { "aria-invalid": !!err || undefined, "aria-describedby": err ? `${id}-error` : f.description ? `${id}-hint` : undefined, disabled };
        const v = answers[f.id];
        if (f.type === "heading") return <h3 key={f.id} className="font-display border-b border-ink/10 pt-3 pb-1 text-lg font-bold">{f.label}</h3>;
        if (f.type === "instructions")
          return (
            <div key={f.id} className="flex gap-3 rounded-2xl border border-blue/25 bg-ice px-4 py-3 text-sm">
              <Info className="mt-0.5 size-4 shrink-0 text-blue" aria-hidden />
              <div><p className="font-bold">{f.label}</p>{f.description && <p className="text-ink/70">{f.description}</p>}</div>
            </div>
          );
        if (f.type === "acknowledgement")
          return (
            <div key={f.id}>
              <label className={cn("flex cursor-pointer items-start gap-3 rounded-2xl border px-4 py-3 text-sm", err ? "border-coral bg-coral/10" : "border-ink/15 bg-white")}>
                <input type="checkbox" className="mt-0.5 size-4 accent-blue" checked={v === true} onChange={(e) => onChange(f.id, e.target.checked)} {...aria} />
                <span>{f.label}{f.required && <span className="text-[#c0392b]"> *</span>}</span>
              </label>
              {err && <p id={`${id}-error`} role="alert" className="mt-1 text-xs font-semibold text-[#b3261e]">{err}</p>}
            </div>
          );
        return (
          <Field key={f.id} label={f.label} htmlFor={id} hint={f.description} error={err} required={f.required}>
            {f.type === "long_text" || f.type === "rich_text" ? (
              <textarea id={id} className={cn(inputCls, f.type === "rich_text" ? "min-h-40 font-mono" : "min-h-28")} placeholder={f.placeholder ?? (f.type === "rich_text" ? "Markdown supported" : "")} value={String(v ?? "")} onChange={(e) => onChange(f.id, e.target.value)} {...aria} />
            ) : f.type === "select" ? (
              <select id={id} className={inputCls} value={String(v ?? "")} onChange={(e) => onChange(f.id, e.target.value)} {...aria}>
                <option value="">Choose…</option>
                {f.options?.map((o) => <option key={o}>{o}</option>)}
              </select>
            ) : f.type === "radio" ? (
              <div role="radiogroup" aria-labelledby={id} className="flex flex-wrap gap-2">
                {f.options?.map((o) => (
                  <label key={o} className={cn("flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm", v === o ? "border-ink bg-yellow" : "border-ink/20 bg-white hover:border-ink/40")}>
                    <input type="radio" name={id} className="sr-only" checked={v === o} onChange={() => onChange(f.id, o)} disabled={disabled} />
                    {o}
                  </label>
                ))}
              </div>
            ) : f.type === "checkboxes" ? (
              <div className="flex flex-wrap gap-2" role="group" aria-label={f.label}>
                {f.options?.map((o) => {
                  const arr = Array.isArray(v) ? (v as string[]) : [];
                  const on = arr.includes(o);
                  return (
                    <label key={o} className={cn("flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm", on ? "border-ink bg-lime" : "border-ink/20 bg-white hover:border-ink/40")}>
                      <input type="checkbox" className="sr-only" checked={on} onChange={() => onChange(f.id, on ? arr.filter((x) => x !== o) : [...arr, o])} disabled={disabled} />
                      {o}
                    </label>
                  );
                })}
              </div>
            ) : f.type === "file" || f.type === "files" || f.type === "image" ? (
              <FileField field={f} id={id} value={(Array.isArray(v) ? v : []) as Attachment[]} onChange={(a) => onChange(f.id, a)} onError={onFileError} disabled={disabled} invalid={!!err} />
            ) : (
              <input
                id={id}
                className={inputCls}
                type={f.type === "number" ? "number" : f.type === "email" ? "email" : f.type === "date" ? "date" : f.type.endsWith("url") ? "url" : "text"}
                inputMode={f.type.endsWith("url") ? "url" : undefined}
                placeholder={f.placeholder ?? (f.type === "repo_url" ? "https://github.com/…" : f.type.endsWith("url") ? "https://" : "")}
                value={String(v ?? "")}
                onChange={(e) => onChange(f.id, f.type === "number" ? (e.target.value === "" ? null : Number(e.target.value)) : e.target.value)}
                {...aria}
              />
            )}
          </Field>
        );
      })}
    </div>
  );
}

function FileField({ field, id, value, onChange, onError, disabled, invalid }: { field: SubmissionField; id: string; value: Attachment[]; onChange: (a: Attachment[]) => void; onError?: (m: string) => void; disabled?: boolean; invalid?: boolean }) {
  const multiple = field.type === "files";
  const add = (files: FileList | null) => {
    if (!files) return;
    const next: Attachment[] = [];
    for (const file of Array.from(files)) {
      const e = checkFile(field, file);
      if (e) onError?.(e);
      else next.push({ id: `${file.name}-${file.size}-${file.lastModified}`, name: file.name, size: file.size, type: file.type });
    }
    if (next.length) onChange(multiple ? [...value, ...next] : next.slice(0, 1));
  };
  return (
    <div>
      <label
        htmlFor={id}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!disabled) add(e.dataTransfer.files);
        }}
        className={cn("flex cursor-pointer flex-col items-center gap-1 rounded-2xl border-2 border-dashed px-4 py-6 text-center text-sm transition-colors", invalid ? "border-coral bg-coral/5" : "border-ink/20 bg-white hover:border-blue hover:bg-ice/40", disabled && "pointer-events-none opacity-50")}
      >
        <FileUp className="size-6 text-blue" aria-hidden />
        <span className="font-semibold">Drop {multiple ? "files" : "a file"} or <span className="text-blue underline">browse</span></span>
        <span className="text-xs text-ink/55">{field.accept?.join(", ") ?? "Any type"}{field.maxSizeMB ? ` · max ${field.maxSizeMB} MB` : ""} · demo: stays on your device</span>
        <input id={id} type="file" className="sr-only" multiple={multiple} accept={field.accept?.join(",")} onChange={(e) => { add(e.target.files); e.target.value = ""; }} disabled={disabled} />
      </label>
      {value.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {value.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2 rounded-xl border border-ink/10 bg-paper px-3 py-2 text-sm">
              <span className="truncate font-medium">{a.name}</span>
              <span className="flex shrink-0 items-center gap-2 text-xs text-ink/55">
                {fmtBytes(a.size)}
                {!disabled && <button type="button" onClick={() => onChange(value.filter((x) => x.id !== a.id))} aria-label={`Remove ${a.name}`} className="rounded p-1 hover:bg-ink/10"><X className="size-3.5" /></button>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
