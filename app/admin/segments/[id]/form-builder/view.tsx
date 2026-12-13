"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Reorder, useDragControls } from "motion/react";
import {
  AlignLeft, ArrowDown, ArrowLeft, ArrowUp, AtSign, Calendar, CircleDot, Copy, FileText, Files, GitBranch, GripVertical, Hash, Heading, History,
  Image as ImageIcon, Info, Link2, ListChecks, ListFilter, Plus, Save, ShieldCheck, Trash2, Type, Upload, Video, Eye, Pencil, X, Send,
  type LucideIcon,
} from "lucide-react";
import type { AnswerValue, FieldType, SubmissionField, SubmissionForm } from "@/types/platform";
import { api, type SegmentView } from "@/services";
import { useAction, useServiceQuery } from "@/hooks/use-service";
import { Async, Button, Card, ConfirmDialog, EmptyState, Field, Modal, Notice, StatusPill, inputCls } from "@/components/ui/app-kit";
import { toast } from "@/components/ui/toast";
import { FormRenderer, validateAnswers, isLayoutField } from "@/features/forms/FormRenderer";
import { Gate, keepOpenOnFail } from "@/features/admin-competition/shared";
import { cn } from "@/lib/accent";
import { fmtDateTime } from "@/lib/platform-utils";

export const fieldTypes: { type: FieldType; label: string; icon: LucideIcon; group: "Input" | "Choice" | "Files & links" | "Layout" }[] = [
  { type: "short_text", label: "Short text", icon: Type, group: "Input" },
  { type: "long_text", label: "Long text", icon: AlignLeft, group: "Input" },
  { type: "rich_text", label: "Rich text", icon: FileText, group: "Input" },
  { type: "number", label: "Number", icon: Hash, group: "Input" },
  { type: "email", label: "Email", icon: AtSign, group: "Input" },
  { type: "date", label: "Date", icon: Calendar, group: "Input" },
  { type: "select", label: "Dropdown", icon: ListFilter, group: "Choice" },
  { type: "radio", label: "Single choice", icon: CircleDot, group: "Choice" },
  { type: "checkboxes", label: "Multiple choice", icon: ListChecks, group: "Choice" },
  { type: "acknowledgement", label: "Acknowledgement", icon: ShieldCheck, group: "Choice" },
  { type: "url", label: "URL", icon: Link2, group: "Files & links" },
  { type: "repo_url", label: "Repository URL", icon: GitBranch, group: "Files & links" },
  { type: "video_url", label: "Video URL", icon: Video, group: "Files & links" },
  { type: "file", label: "File upload", icon: Upload, group: "Files & links" },
  { type: "files", label: "Multiple files", icon: Files, group: "Files & links" },
  { type: "image", label: "Image upload", icon: ImageIcon, group: "Files & links" },
  { type: "heading", label: "Section heading", icon: Heading, group: "Layout" },
  { type: "instructions", label: "Instructions", icon: Info, group: "Layout" },
];
const meta = (t: FieldType) => fieldTypes.find((f) => f.type === t)!;
const hasOptions = (t: FieldType) => t === "select" || t === "radio" || t === "checkboxes";
const isFile = (t: FieldType) => t === "file" || t === "files" || t === "image";
const rid = () => Math.random().toString(36).slice(2, 8);

function newField(type: FieldType): SubmissionField {
  const base: SubmissionField = { id: `${type}_${rid()}`, type, label: meta(type).label, required: false };
  if (hasOptions(type)) base.options = ["Option 1", "Option 2"];
  if (type === "image") Object.assign(base, { accept: ["image/*"], maxSizeMB: 5 });
  if (type === "file" || type === "files") Object.assign(base, { accept: [".pdf"], maxSizeMB: 10 });
  if (type === "acknowledgement") Object.assign(base, { label: "I confirm this submission follows the rules.", required: true });
  if (type === "instructions") base.description = "Explain what participants need to know.";
  return base;
}

export function View() {
  const { id } = useParams<{ id: string }>();
  const q = useServiceQuery(() => Promise.all([api.getSegment(id, { includeUnpublished: true }), api.getSubmissionForm(id, { draft: true })]), [id]);
  return (
    <Gate perm="segments.manage">
      <Async q={q}>
        {([seg, form]) => (!seg ? <EmptyState title="Segment not found" action={<Button href="/admin/segments">Back</Button>} /> : <Builder key={`${form?.version}-${form?.updatedAt}`} seg={seg} form={form} />)}
      </Async>
    </Gate>
  );
}

function Builder({ seg, form }: { seg: SegmentView; form: SubmissionForm | null }) {
  const [saved, setSaved] = useState<SubmissionField[]>(form?.fields ?? []);
  const [fields, setFields] = useState<SubmissionField[]>(form?.fields ?? []);
  const [selected, setSelected] = useState<string | null>(form?.fields[0]?.id ?? null);
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [publishing, setPublishing] = useState(false);
  const [history, setHistory] = useState(false);
  const { run, pending } = useAction();
  const dirty = JSON.stringify(fields) !== JSON.stringify(saved);
  const sel = fields.find((f) => f.id === selected) ?? null;

  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const add = (type: FieldType) => {
    const f = newField(type);
    const i = selected ? fields.findIndex((x) => x.id === selected) + 1 : fields.length;
    setFields([...fields.slice(0, i), f, ...fields.slice(i)]);
    setSelected(f.id);
    setMode("edit");
  };
  const update = (patch: Partial<SubmissionField>) => setFields((fs) => fs.map((f) => (f.id === selected ? { ...f, ...patch } : f)));
  const move = (id: string, dir: -1 | 1) => {
    const i = fields.findIndex((f) => f.id === id);
    const j = i + dir;
    if (j < 0 || j >= fields.length) return;
    const next = [...fields];
    [next[i], next[j]] = [next[j], next[i]];
    setFields(next);
  };
  const duplicate = (id: string) => {
    const i = fields.findIndex((f) => f.id === id);
    const copy = { ...structuredClone(fields[i]), id: `${fields[i].type}_${rid()}`, label: `${fields[i].label} (copy)` };
    setFields([...fields.slice(0, i + 1), copy, ...fields.slice(i + 1)]);
    setSelected(copy.id);
  };
  const remove = (id: string) => {
    const dependents = fields.filter((f) => f.showIf?.fieldId === id);
    setFields(fields.filter((f) => f.id !== id).map((f) => (f.showIf?.fieldId === id ? { ...f, showIf: undefined } : f)));
    if (dependents.length) toast(`Removed the condition from ${dependents.length} dependent field(s).`, "info");
    setSelected(null);
  };
  // conditions must point at an earlier field
  const brokenConditions = fields.filter((f, i) => f.showIf && fields.findIndex((x) => x.id === f.showIf!.fieldId) >= i);
  const issues = [
    ...fields.filter((f) => !f.label.trim()).map(() => "A field has no label."),
    ...fields.filter((f) => hasOptions(f.type) && (!f.options || f.options.filter(Boolean).length < 2)).map((f) => `“${f.label}” needs at least 2 options.`),
    ...brokenConditions.map((f) => `“${f.label}” depends on a field placed after it.`),
  ];
  const save = () => run("save", async () => { const r = await api.saveFormDraft(seg.slug, fields); setSaved(fields); return r; }, "Draft saved");
  const live = form?.publishedVersions.at(-1);

  return (
    <div className="flex min-h-[calc(100svh-9rem)] flex-col">
      {/* Toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Link href={`/admin/segments/${seg.slug}`} className="rounded-full p-2 hover:bg-ink/5" aria-label="Back to segment settings"><ArrowLeft className="size-5" /></Link>
        <div className="min-w-0">
          <p className="mono-label text-blue">Submission form</p>
          <h1 className="font-display truncate text-2xl font-bold">{seg.name}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill status={form?.status ?? "draft"} label={`v${form?.version ?? 1} · ${form?.status === "published" && !dirty ? "Published" : "Draft"}`} />
          {dirty && <StatusPill tone="warning" label="Unsaved changes" />}
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <div role="group" aria-label="Builder mode" className="flex rounded-full border border-ink/20 bg-white p-0.5">
            {(["edit", "preview"] as const).map((m) => (
              <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)} className={cn("flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold", mode === m ? "bg-ink text-paper" : "text-ink/60")}>
                {m === "edit" ? <Pencil className="size-3.5" /> : <Eye className="size-3.5" />}{m === "edit" ? "Edit" : "Preview"}
              </button>
            ))}
          </div>
          <Button variant="secondary" size="sm" icon={<History className="size-4" />} onClick={() => setHistory(true)}>Versions ({form?.publishedVersions.length ?? 0})</Button>
          <Button variant="secondary" size="sm" icon={<Save className="size-4" />} disabled={!dirty} loading={pending === "save"} onClick={save}>Save draft</Button>
          <Button size="sm" icon={<Send className="size-4" />} disabled={issues.length > 0 || (!dirty && form?.status === "published")} onClick={() => setPublishing(true)}>Publish</Button>
        </div>
      </div>
      {issues.length > 0 && (
        <Notice tone="warning" className="mb-4" title="Fix before publishing">
          <ul className="list-disc pl-5">{[...new Set(issues)].map((i) => <li key={i}>{i}</li>)}</ul>
        </Notice>
      )}

      {mode === "preview" ? (
        <Card className="mx-auto w-full max-w-2xl p-6">
          <p className="mono-label text-ink/50">Participant preview · same renderer as the portal</p>
          <h2 className="font-display mt-1 mb-5 text-2xl font-bold">{seg.name} submission</h2>
          {fields.length ? (
            <>
              <FormRenderer fields={fields} answers={answers} onChange={(id, v) => setAnswers((a) => ({ ...a, [id]: v }))} errors={errors} onFileError={(m) => toast(m, "error")} />
              <div className="mt-6 flex gap-2">
                <Button onClick={() => { const e = validateAnswers(fields, answers); setErrors(e); toast(Object.keys(e).length ? `${Object.keys(e).length} field(s) need attention` : "Valid — this would submit", Object.keys(e).length ? "error" : "success"); }}>Test validation</Button>
                <Button variant="ghost" onClick={() => { setAnswers({}); setErrors({}); }}>Reset preview</Button>
              </div>
            </>
          ) : <EmptyState title="No fields yet">Add fields in edit mode.</EmptyState>}
        </Card>
      ) : (
        <div className="grid flex-1 gap-4 lg:grid-cols-[220px_minmax(0,1fr)_300px]">
          {/* Palette */}
          <Card className="h-fit p-3 lg:sticky lg:top-20">
            <h2 className="px-2 pb-2 text-sm font-bold">Add a field</h2>
            {(["Input", "Choice", "Files & links", "Layout"] as const).map((g) => (
              <div key={g} className="mb-3">
                <p className="px-2 pb-1 text-[11px] font-bold tracking-widest text-ink/40 uppercase">{g}</p>
                <ul className="grid grid-cols-2 gap-1 lg:grid-cols-1">
                  {fieldTypes.filter((t) => t.group === g).map((t) => (
                    <li key={t.type}>
                      <button onClick={() => add(t.type)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-ice">
                        <t.icon className="size-4 text-blue" aria-hidden /> {t.label}
                        <Plus className="ml-auto size-3.5 text-ink/30" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </Card>

          {/* Canvas */}
          <div className="min-w-0">
            {fields.length === 0 ? (
              <EmptyState title="Start building the form" icon={<Plus className="size-5" />}>Pick a field type on the left. Participants will see exactly what you build here.</EmptyState>
            ) : (
              <Reorder.Group axis="y" values={fields} onReorder={setFields} className="space-y-2" aria-label="Form fields. Use the arrow buttons to reorder with a keyboard.">
                {fields.map((f, i) => (
                  <CanvasItem key={f.id} f={f} index={i} total={fields.length} selected={f.id === selected} onSelect={() => setSelected(f.id)} onMove={(d) => move(f.id, d)} onDuplicate={() => duplicate(f.id)} onRemove={() => remove(f.id)} condLabel={f.showIf ? fields.find((x) => x.id === f.showIf!.fieldId)?.label : undefined} broken={brokenConditions.includes(f)} />
                ))}
              </Reorder.Group>
            )}
          </div>

          {/* Inspector */}
          <Card className="h-fit lg:sticky lg:top-20">
            <div className="border-b border-ink/10 px-4 py-3"><h2 className="text-sm font-bold">Field properties</h2></div>
            {sel ? <Inspector key={sel.id} f={sel} fields={fields} update={update} /> : <p className="p-4 text-sm text-ink/55">Select a field to edit its properties.</p>}
          </Card>
        </div>
      )}

      <ConfirmDialog
        open={publishing}
        onClose={() => setPublishing(false)}
        title={`Publish version ${form?.status === "published" ? (form.version + 1) : form?.version ?? 1}?`}
        description="Participants will see this form immediately. Submissions already made keep the version they were submitted with."
        confirmLabel="Publish form"
        details={live ? <p className="text-sm text-ink/65">Currently live: v{live.version} ({live.fields.length} fields), published {fmtDateTime(live.publishedAt)}.</p> : <p className="text-sm text-ink/65">This is the first published version.</p>}
        onConfirm={() => keepOpenOnFail(run("publish", async () => { if (dirty || form?.status !== "draft") await api.saveFormDraft(seg.slug, fields); await api.publishForm(seg.slug); setSaved(fields); return true as const; }, "Form published"))}
      />
      <VersionHistory open={history} onClose={() => setHistory(false)} form={form} />
    </div>
  );
}

function CanvasItem({ f, index, total, selected, onSelect, onMove, onDuplicate, onRemove, condLabel, broken }: { f: SubmissionField; index: number; total: number; selected: boolean; onSelect: () => void; onMove: (d: -1 | 1) => void; onDuplicate: () => void; onRemove: () => void; condLabel?: string; broken: boolean }) {
  const controls = useDragControls();
  const M = meta(f.type);
  return (
    <Reorder.Item value={f} dragListener={false} dragControls={controls} className={cn("relative rounded-2xl border bg-white", selected ? "border-ink shadow-[var(--shadow-hard-sm)]" : "border-ink/10 hover:border-ink/30")}>
      <div className="flex items-start gap-2 p-3">
        <button onPointerDown={(e) => controls.start(e)} className="mt-0.5 cursor-grab touch-none rounded p-1 text-ink/40 hover:bg-ink/5 active:cursor-grabbing" aria-label={`Drag to reorder ${f.label}`} tabIndex={-1}>
          <GripVertical className="size-4" />
        </button>
        <button onClick={onSelect} className="min-w-0 flex-1 text-left" aria-pressed={selected}>
          <span className="flex items-center gap-2 text-xs font-semibold text-ink/50"><M.icon className="size-3.5 text-blue" aria-hidden />{M.label}{f.required && <span className="text-[#c0392b]">· Required</span>}</span>
          <span className={cn("mt-0.5 block truncate font-semibold", f.type === "heading" && "font-display text-lg")}>{f.label || <em className="text-ink/40">Untitled</em>}</span>
          {f.description && <span className="block truncate text-xs text-ink/55">{f.description}</span>}
          {hasOptions(f.type) && <span className="mt-1 flex flex-wrap gap-1">{f.options?.slice(0, 5).map((o) => <span key={o} className="rounded bg-ink/5 px-1.5 text-xs">{o}</span>)}</span>}
          {condLabel && <span className={cn("mt-1 inline-flex items-center gap-1 rounded px-1.5 text-xs", broken ? "bg-coral/30" : "bg-violet/30")}><GitBranch className="size-3" /> Shown when “{condLabel}” = {f.showIf!.equals}</span>}
        </button>
        <div className="flex shrink-0 items-center gap-0.5">
          <IconBtn label={`Move ${f.label} up`} disabled={index === 0} onClick={() => onMove(-1)}><ArrowUp className="size-4" /></IconBtn>
          <IconBtn label={`Move ${f.label} down`} disabled={index === total - 1} onClick={() => onMove(1)}><ArrowDown className="size-4" /></IconBtn>
          <IconBtn label={`Duplicate ${f.label}`} onClick={onDuplicate}><Copy className="size-4" /></IconBtn>
          <IconBtn label={`Delete ${f.label}`} onClick={onRemove} danger><Trash2 className="size-4" /></IconBtn>
        </div>
      </div>
    </Reorder.Item>
  );
}

function IconBtn({ label, children, danger, ...rest }: { label: string; danger?: boolean } & React.ComponentProps<"button">) {
  return <button aria-label={label} title={label} className={cn("rounded-lg p-1.5 text-ink/55 hover:bg-ink/5 hover:text-ink disabled:opacity-25", danger && "hover:bg-coral/20 hover:text-[#b3261e]")} {...rest}>{children}</button>;
}

function Inspector({ f, fields, update }: { f: SubmissionField; fields: SubmissionField[]; update: (p: Partial<SubmissionField>) => void }) {
  const idx = fields.findIndex((x) => x.id === f.id);
  const sources = fields.slice(0, idx).filter((x) => (x.type === "select" || x.type === "radio") && x.options?.length);
  const src = f.showIf ? fields.find((x) => x.id === f.showIf!.fieldId) : undefined;
  const layout = isLayoutField(f);
  return (
    <div className="space-y-4 p-4">
      <Field label={f.type === "acknowledgement" ? "Statement" : f.type === "heading" ? "Heading text" : "Label"} htmlFor="fi-label" required>
        <input id="fi-label" className={inputCls} value={f.label} onChange={(e) => update({ label: e.target.value })} />
      </Field>
      {f.type !== "heading" && f.type !== "acknowledgement" && (
        <Field label={f.type === "instructions" ? "Body" : "Help text"} htmlFor="fi-desc">
          <textarea id="fi-desc" className={inputCls + " min-h-16"} value={f.description ?? ""} onChange={(e) => update({ description: e.target.value || undefined })} />
        </Field>
      )}
      {!layout && !hasOptions(f.type) && !isFile(f.type) && f.type !== "acknowledgement" && f.type !== "date" && (
        <Field label="Placeholder" htmlFor="fi-ph"><input id="fi-ph" className={inputCls} value={f.placeholder ?? ""} onChange={(e) => update({ placeholder: e.target.value || undefined })} /></Field>
      )}
      {!layout && (
        <label className="flex items-center justify-between gap-2 rounded-xl border border-ink/10 px-3 py-2 text-sm font-semibold">
          Required <input type="checkbox" className="size-4 accent-blue" checked={f.required} onChange={(e) => update({ required: e.target.checked })} />
        </label>
      )}
      {hasOptions(f.type) && <OptionsEditor options={f.options ?? []} onChange={(options) => update({ options })} />}
      {isFile(f.type) && (
        <>
          <Field label="Accepted types" htmlFor="fi-acc" hint="Comma separated, e.g. .pdf, image/*">
            <input id="fi-acc" className={inputCls} value={(f.accept ?? []).join(", ")} onChange={(e) => update({ accept: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} />
          </Field>
          <Field label="Max size (MB)" htmlFor="fi-max">
            <input id="fi-max" type="number" min={1} max={500} className={inputCls} value={f.maxSizeMB ?? ""} onChange={(e) => update({ maxSizeMB: e.target.value ? Number(e.target.value) : undefined })} />
          </Field>
        </>
      )}
      <fieldset className="space-y-2 rounded-xl border border-ink/10 p-3">
        <legend className="px-1 text-sm font-semibold">Conditional visibility</legend>
        {sources.length === 0 ? (
          <p className="text-xs text-ink/55">Add a dropdown or single-choice field above this one to show it conditionally.</p>
        ) : (
          <>
            <select aria-label="Show only when field" className={inputCls} value={f.showIf?.fieldId ?? ""} onChange={(e) => { const s = sources.find((x) => x.id === e.target.value); update({ showIf: s ? { fieldId: s.id, equals: s.options![0] } : undefined }); }}>
              <option value="">Always show</option>
              {sources.map((s) => <option key={s.id} value={s.id}>When “{s.label}”…</option>)}
            </select>
            {src && (
              <select aria-label="equals value" className={inputCls} value={f.showIf!.equals} onChange={(e) => update({ showIf: { fieldId: src.id, equals: e.target.value } })}>
                {src.options!.map((o) => <option key={o} value={o}>equals “{o}”</option>)}
              </select>
            )}
          </>
        )}
      </fieldset>
      <p className="font-mono text-[11px] text-ink/40">id: {f.id}</p>
    </div>
  );
}

function OptionsEditor({ options, onChange }: { options: string[]; onChange: (o: string[]) => void }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold">Options</legend>
      {options.map((o, i) => (
        <div key={i} className="flex gap-1">
          <input aria-label={`Option ${i + 1}`} className={inputCls + " py-1.5"} value={o} onChange={(e) => onChange(options.map((x, j) => (j === i ? e.target.value : x)))} />
          <button aria-label={`Remove option ${i + 1}`} className="rounded-lg px-2 text-ink/50 hover:bg-coral/20" onClick={() => onChange(options.filter((_, j) => j !== i))}><X className="size-4" /></button>
        </div>
      ))}
      <Button size="xs" variant="secondary" icon={<Plus className="size-3.5" />} onClick={() => onChange([...options, `Option ${options.length + 1}`])}>Add option</Button>
      {new Set(options).size !== options.length && <p className="text-xs font-semibold text-[#b3261e]">Options must be unique.</p>}
    </fieldset>
  );
}

function VersionHistory({ open, onClose, form }: { open: boolean; onClose: () => void; form: SubmissionForm | null }) {
  const [view, setView] = useState<number | null>(null);
  const versions = [...(form?.publishedVersions ?? [])].reverse();
  const v = versions.find((x) => x.version === view);
  return (
    <Modal open={open} onClose={() => { setView(null); onClose(); }} title={v ? `Version ${v.version}` : "Published versions"} description={v ? `Published ${fmtDateTime(v.publishedAt)} · read-only` : "Each publish creates a version. Submissions remember which version they used."} size="lg">
      {v ? (
        <>
          <Button variant="ghost" size="sm" icon={<ArrowLeft className="size-4" />} onClick={() => setView(null)} className="mb-4">All versions</Button>
          <FormRenderer fields={v.fields} answers={{}} onChange={() => {}} disabled />
        </>
      ) : versions.length === 0 ? (
        <EmptyState title="Not published yet">Publish the form to create version 1.</EmptyState>
      ) : (
        <ul className="divide-y divide-ink/10">
          {versions.map((x, i) => (
            <li key={x.version} className="flex items-center justify-between gap-3 py-3">
              <div><p className="font-semibold">Version {x.version} {i === 0 && <StatusPill status="published" label="Live" className="ml-1" />}</p><p className="text-xs text-ink/55">{fmtDateTime(x.publishedAt)} · {x.fields.length} fields</p></div>
              <Button size="sm" variant="secondary" onClick={() => setView(x.version)}>View</Button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
