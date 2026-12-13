"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowDown, ArrowLeft, ArrowUp, Plus, Save, Send, Trash2, X } from "lucide-react";
import type { Rubric, RubricCriterion } from "@/types/platform";
import { api, type SegmentView } from "@/services";
import { useAction, useServiceQuery } from "@/hooks/use-service";
import { Async, Button, Card, CardHeader, ConfirmDialog, EmptyState, Field, Notice, Progress, StatusPill, inputCls } from "@/components/ui/app-kit";
import { Gate, keepOpenOnFail } from "@/features/admin-competition/shared";
import { RubricScorer } from "@/features/judging/RubricScorer";
import { evaluationScore } from "@/lib/platform-utils";
import { cn } from "@/lib/accent";

export function View() {
  const { id } = useParams<{ id: string }>();
  const q = useServiceQuery(() => Promise.all([api.getSegment(id, { includeUnpublished: true }), api.getRubric(id)]), [id]);
  return (
    <Gate perm="segments.manage">
      <Async q={q}>{([seg, rubric]) => (!seg ? <EmptyState title="Segment not found" action={<Button href="/admin/segments">Back</Button>} /> : <Editor key={`${rubric?.version}-${rubric?.updatedAt}-${rubric?.status}`} seg={seg} rubric={rubric} />)}</Async>
    </Gate>
  );
}

const blank = (): RubricCriterion => ({ id: `c_${Math.random().toString(36).slice(2, 7)}`, name: "New criterion", description: "", maxScore: 10, weight: 0, instructions: "", levels: [], requireFeedback: false });

function Editor({ seg, rubric }: { seg: SegmentView; rubric: Rubric | null }) {
  const [saved, setSaved] = useState(rubric?.criteria ?? []);
  const [criteria, setCriteria] = useState<RubricCriterion[]>(rubric?.criteria ?? []);
  const [publishing, setPublishing] = useState(false);
  const [sample, setSample] = useState<{ scores: Record<string, number>; feedback: Record<string, string> }>({ scores: {}, feedback: {} });
  const { run, pending } = useAction();
  const dirty = JSON.stringify(criteria) !== JSON.stringify(saved);
  const total = criteria.reduce((s, c) => s + (Number(c.weight) || 0), 0);
  const ok = Math.round(total) === 100 && criteria.length > 0 && criteria.every((c) => c.name.trim() && c.maxScore > 0);

  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const upd = (i: number, p: Partial<RubricCriterion>) => setCriteria((cs) => cs.map((c, j) => (j === i ? { ...c, ...p } : c)));
  const move = (i: number, d: number) => setCriteria((cs) => { const n = [...cs]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; });

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Link href={`/admin/segments/${seg.slug}`} className="rounded-full p-2 hover:bg-ink/5" aria-label="Back to segment"><ArrowLeft className="size-5" /></Link>
        <div>
          <p className="mono-label text-blue">Judging rubric</p>
          <h1 className="font-display text-2xl font-bold">{seg.name}</h1>
        </div>
        <StatusPill status={rubric?.status ?? "draft"} label={`v${rubric?.version ?? 1} · ${rubric?.status === "published" && !dirty ? "Published" : "Draft"}`} />
        {dirty && <StatusPill tone="warning" label="Unsaved changes" />}
        <div className="ml-auto flex gap-2">
          <Button variant="secondary" size="sm" icon={<Save className="size-4" />} disabled={!dirty} loading={pending === "save"} onClick={() => run("save", async () => { await api.saveRubricDraft(seg.slug, criteria); setSaved(criteria); }, "Rubric draft saved")}>Save draft</Button>
          <Button size="sm" icon={<Send className="size-4" />} disabled={!ok || (!dirty && rubric?.status === "published")} onClick={() => setPublishing(true)}>Publish</Button>
        </div>
      </div>
      <Notice tone="info" className="mb-5" title="Criteria are illustrative">Final judging criteria will be confirmed by the organizing committee. Publishing makes this rubric available to judges.</Notice>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex items-center justify-between text-sm font-semibold">
              <span>Total weight</span>
              <span className={cn("tabular-nums", Math.round(total) === 100 ? "text-ink" : "text-[#b3261e]")} aria-live="polite">{total}% {Math.round(total) === 100 ? "✓" : `(needs ${100 - total > 0 ? "+" : ""}${100 - total}%)`}</span>
            </div>
            <Progress value={Math.min(total, 100)} className="mt-2" label="Total weight" />
          </Card>
          {criteria.length === 0 && <EmptyState title="No criteria yet" action={<Button icon={<Plus className="size-4" />} onClick={() => setCriteria([blank()])}>Add criterion</Button>} />}
          {criteria.map((c, i) => (
            <Card key={c.id}>
              <div className="flex items-center gap-2 border-b border-ink/10 px-4 py-2.5">
                <span className="font-display text-lg font-bold text-ink/30 tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                <span className="flex-1 truncate font-semibold">{c.name || "Untitled"}</span>
                <button aria-label={`Move ${c.name} up`} disabled={i === 0} onClick={() => move(i, -1)} className="rounded p-1.5 hover:bg-ink/5 disabled:opacity-25"><ArrowUp className="size-4" /></button>
                <button aria-label={`Move ${c.name} down`} disabled={i === criteria.length - 1} onClick={() => move(i, 1)} className="rounded p-1.5 hover:bg-ink/5 disabled:opacity-25"><ArrowDown className="size-4" /></button>
                <button aria-label={`Delete ${c.name}`} onClick={() => setCriteria(criteria.filter((_, j) => j !== i))} className="rounded p-1.5 hover:bg-coral/20"><Trash2 className="size-4" /></button>
              </div>
              <div className="grid gap-3 p-4 sm:grid-cols-4">
                <Field label="Name" htmlFor={`${c.id}-n`} className="sm:col-span-2" required error={!c.name.trim() ? "Required" : null}><input id={`${c.id}-n`} className={inputCls} value={c.name} onChange={(e) => upd(i, { name: e.target.value })} /></Field>
                <Field label="Max score" htmlFor={`${c.id}-m`}><input id={`${c.id}-m`} type="number" min={1} max={100} className={inputCls} value={c.maxScore} onChange={(e) => upd(i, { maxScore: Math.max(1, Number(e.target.value) || 1) })} /></Field>
                <Field label="Weight %" htmlFor={`${c.id}-w`}><input id={`${c.id}-w`} type="number" min={0} max={100} className={inputCls} value={c.weight} onChange={(e) => upd(i, { weight: Math.max(0, Number(e.target.value) || 0) })} /></Field>
                <Field label="Description" htmlFor={`${c.id}-d`} className="sm:col-span-4"><input id={`${c.id}-d`} className={inputCls} value={c.description} onChange={(e) => upd(i, { description: e.target.value })} /></Field>
                <Field label="Judge instructions" htmlFor={`${c.id}-i`} className="sm:col-span-4"><textarea id={`${c.id}-i`} className={inputCls + " min-h-16"} value={c.instructions} onChange={(e) => upd(i, { instructions: e.target.value })} /></Field>
                <fieldset className="sm:col-span-4">
                  <legend className="text-sm font-semibold">Scoring levels <span className="font-normal text-ink/55">(optional quick-pick buttons)</span></legend>
                  <div className="mt-2 space-y-1.5">
                    {c.levels.map((l, k) => (
                      <div key={k} className="flex gap-2">
                        <input aria-label={`Level ${k + 1} label`} className={inputCls + " py-1.5"} value={l.label} onChange={(e) => upd(i, { levels: c.levels.map((x, j) => (j === k ? { ...x, label: e.target.value } : x)) })} />
                        <input aria-label={`Level ${k + 1} score`} type="number" min={0} max={c.maxScore} step={0.5} className={inputCls + " w-24 py-1.5"} value={l.score} onChange={(e) => upd(i, { levels: c.levels.map((x, j) => (j === k ? { ...x, score: Math.min(c.maxScore, Number(e.target.value) || 0) } : x)) })} />
                        <button aria-label={`Remove level ${k + 1}`} onClick={() => upd(i, { levels: c.levels.filter((_, j) => j !== k) })} className="rounded-lg px-2 hover:bg-coral/20"><X className="size-4" /></button>
                      </div>
                    ))}
                    <div className="flex flex-wrap gap-2">
                      <Button size="xs" variant="secondary" icon={<Plus className="size-3.5" />} onClick={() => upd(i, { levels: [...c.levels, { label: "Level", score: c.maxScore }] })}>Add level</Button>
                      {c.levels.length === 0 && <Button size="xs" variant="ghost" onClick={() => upd(i, { levels: [{ label: "Weak", score: Math.round(c.maxScore * 0.3) }, { label: "Good", score: Math.round(c.maxScore * 0.7) }, { label: "Excellent", score: c.maxScore }] })}>Use Weak / Good / Excellent</Button>}
                    </div>
                  </div>
                </fieldset>
                <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-4"><input type="checkbox" className="size-4 accent-blue" checked={c.requireFeedback} onChange={(e) => upd(i, { requireFeedback: e.target.checked })} /> Require written feedback for this criterion</label>
              </div>
            </Card>
          ))}
          {criteria.length > 0 && <Button variant="secondary" icon={<Plus className="size-4" />} onClick={() => setCriteria([...criteria, blank()])}>Add criterion</Button>}
        </div>

        <Card className="h-fit xl:sticky xl:top-20">
          <CardHeader title="Judge preview" description="How judges will score. Try it — nothing is saved." />
          <div className="p-4">
            {criteria.length ? (
              <>
                <RubricScorer criteria={criteria} scores={sample.scores} feedback={sample.feedback} onScore={(id, v) => setSample((s) => ({ ...s, scores: { ...s.scores, [id]: v } }))} onFeedback={(id, v) => setSample((s) => ({ ...s, feedback: { ...s.feedback, [id]: v } }))} />
                <p className="mt-4 rounded-xl bg-paper p-3 text-sm">Weighted total: <strong className="font-display text-xl tabular-nums">{evaluationScore({ scores: sample.scores }, { criteria }).toFixed(1)}</strong> / 100</p>
              </>
            ) : <p className="text-sm text-ink/55">Add criteria to preview.</p>}
          </div>
        </Card>
      </div>

      <ConfirmDialog
        open={publishing}
        onClose={() => setPublishing(false)}
        title="Publish rubric?"
        description="Judges score with this rubric from now on. Evaluations already submitted keep the rubric version they used."
        confirmLabel="Publish rubric"
        onConfirm={() => keepOpenOnFail(run("publish", async () => { if (dirty || rubric?.status !== "draft") await api.saveRubricDraft(seg.slug, criteria); await api.publishRubric(seg.slug); setSaved(criteria); return true as const; }, "Rubric published"))}
      />
    </>
  );
}
