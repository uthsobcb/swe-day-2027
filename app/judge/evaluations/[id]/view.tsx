"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2, CloudOff, Loader2, Lock, Send } from "lucide-react";
import type { Evaluation, Rubric, SubmissionField } from "@/types/platform";
import { api } from "@/services";
import { useAction, useServiceQuery, useSession } from "@/hooks/use-service";
import { Async, Button, Card, CardHeader, ConfirmDialog, EmptyState, Notice, StatusPill, inputCls } from "@/components/ui/app-kit";
import { FormRenderer } from "@/features/forms/FormRenderer";
import { RubricScorer } from "@/features/judging/RubricScorer";
import { evaluationScore, fmtDateTime, fmtTimeOnly } from "@/lib/platform-utils";

export function View() {
  const { id } = useParams<{ id: string }>();
  const { user } = useSession();
  const q = useServiceQuery(async () => {
    if (!user) return null;
    const assigned = await api.getAssignedSubmissions(user.id);
    const sub = assigned.find((s) => s.id === id);
    if (!sub) return { assigned, sub: null };
    const [rubric, form] = await Promise.all([api.getRubric(sub.segmentSlug), api.getSubmissionForm(sub.segmentSlug, { draft: true })]);
    const fields = form?.publishedVersions.find((v) => v.version === sub.formVersion)?.fields ?? form?.fields ?? [];
    return { assigned, sub, rubric, fields };
  }, [id, user?.id]);
  return (
    <Async q={q}>
      {(d) =>
        !d || !d.sub ? (
          <EmptyState title="This submission isn't assigned to you" action={<Button href="/judge">Back to dashboard</Button>}>Judges can only open submissions assigned to them.</EmptyState>
        ) : (
          <Workspace key={d.sub.id} judgeId={user!.id} sub={d.sub} evaluation={d.sub.evaluation} rubric={d.rubric ?? null} fields={d.fields ?? []} ids={d.assigned.map((a) => a.id)} />
        )
      }
    </Async>
  );
}

type Sub = Awaited<ReturnType<typeof api.getAssignedSubmissions>>[number];

function Workspace({ judgeId, sub, evaluation, rubric, fields, ids }: { judgeId: string; sub: Sub; evaluation: Evaluation | null; rubric: Rubric | null; fields: SubmissionField[]; ids: string[] }) {
  const [scores, setScores] = useState<Record<string, number>>(evaluation?.scores ?? {});
  const [feedback, setFeedback] = useState<Record<string, string>>(evaluation?.feedback ?? {});
  const [overall, setOverall] = useState(evaluation?.overall ?? "");
  const [locked, setLocked] = useState(evaluation?.status === "submitted");
  const [dirty, setDirty] = useState(false);
  const [save, setSave] = useState<{ state: "idle" | "saving" | "saved" | "error"; at?: string; msg?: string }>(evaluation ? { state: "saved", at: evaluation.updatedAt } : { state: "idle" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState(false);
  const { run } = useAction();
  const correction = evaluation?.status === "correction_requested";
  const usable = rubric && rubric.status === "published";

  // debounced autosave
  useEffect(() => {
    if (!dirty || locked || !usable) return;
    const t = setTimeout(async () => {
      setSave({ state: "saving" });
      try {
        const ev = await api.saveEvaluationDraft({ judgeId, submissionId: sub.id, scores, feedback, overall });
        setSave({ state: "saved", at: ev.updatedAt });
        setDirty(false);
      } catch (e) {
        setSave({ state: "error", msg: (e as Error).message });
      }
    }, 1200);
    return () => clearTimeout(t);
  }, [dirty, scores, feedback, overall, locked, usable, judgeId, sub.id]);

  const change = <T,>(setter: (fn: (x: T) => T) => void) => (id: string, v: unknown) => { setter((x) => ({ ...x, [id]: v }) as T); setDirty(true); };
  const total = rubric ? evaluationScore({ scores }, rubric) : 0;
  const scored = rubric ? rubric.criteria.filter((c) => scores[c.id] != null).length : 0;
  const idx = ids.indexOf(sub.id);

  const validate = () => {
    const e: Record<string, string> = {};
    rubric?.criteria.forEach((c) => {
      if (scores[c.id] == null) e[c.id] = "Score this criterion.";
      else if (c.requireFeedback && !feedback[c.id]?.trim()) e[c.id] = "Written feedback is required for this criterion.";
    });
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Link href="/judge" className="rounded-full p-2 hover:bg-ink/5" aria-label="Back to dashboard"><ArrowLeft className="size-5" /></Link>
        <div className="min-w-0 flex-1">
          <p className="mono-label text-blue">{sub.segment.name} · {sub.ref}</p>
          <h1 className="font-display truncate text-2xl font-bold sm:text-3xl">{sub.title}</h1>
        </div>
        <nav aria-label="Submission navigation" className="flex items-center gap-1">
          <Button size="sm" variant="secondary" href={idx > 0 ? `/judge/evaluations/${ids[idx - 1]}` : undefined} disabled={idx <= 0} aria-label="Previous submission"><ArrowLeft className="size-4" /></Button>
          <span className="px-2 text-sm tabular-nums">{idx + 1} / {ids.length}</span>
          <Button size="sm" variant="secondary" href={idx < ids.length - 1 ? `/judge/evaluations/${ids[idx + 1]}` : undefined} disabled={idx >= ids.length - 1} aria-label="Next submission"><ArrowRight className="size-4" /></Button>
        </nav>
      </div>

      {correction && !locked && <Notice tone="warning" className="mb-4" title="Correction requested">An organizer re-opened this evaluation. Review your scores and submit again.</Notice>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
        <Card>
          <CardHeader title="Submission" description={`Submitted ${sub.submittedAt ? fmtDateTime(sub.submittedAt) : "—"} · read-only`} />
          <div className="p-5">{fields.length ? <FormRenderer fields={fields} answers={sub.answers} onChange={() => {}} disabled /> : <EmptyState title="No form content" />}</div>
        </Card>

        <div className="space-y-4 lg:sticky lg:top-20 lg:max-h-[calc(100svh-6rem)] lg:overflow-y-auto lg:pb-4">
          <Card className="p-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-sm text-ink/60">Weighted total</p>
                <p className="font-display text-4xl font-bold tabular-nums" aria-live="polite">{total.toFixed(1)}<span className="text-lg text-ink/40"> / 100</span></p>
              </div>
              <div className="text-right text-xs">
                {locked ? <StatusPill status="submitted" label="Submitted" /> : <SaveIndicator s={save} />}
                <p className="mt-1 text-ink/55">{scored}/{rubric?.criteria.length ?? 0} scored</p>
              </div>
            </div>
          </Card>

          {!rubric ? (
            <EmptyState title="No rubric yet">Organizers haven&apos;t published judging criteria for this segment.</EmptyState>
          ) : !usable ? (
            <Notice tone="warning" title="Rubric being updated">Organizers are editing the rubric. Scoring re-opens when it&apos;s published.</Notice>
          ) : (
            <>
              {locked && <Notice tone="success" title="Evaluation submitted" className="flex"><span className="flex items-center gap-2"><Lock className="size-4" />Locked. Organizers can re-open it if a correction is needed.</span></Notice>}
              <RubricScorer criteria={rubric.criteria} scores={scores} feedback={feedback} onScore={change(setScores)} onFeedback={change(setFeedback)} disabled={locked} errors={errors} />
              <Card className="p-4">
                <label htmlFor="overall" className="text-sm font-semibold">Overall comments</label>
                <textarea id="overall" className={inputCls + " mt-2 min-h-24"} disabled={locked} value={overall} onChange={(e) => { setOverall(e.target.value); setDirty(true); }} placeholder="Strengths, weaknesses, advice for the team" />
              </Card>
              {!locked && (
                <Button className="w-full" size="lg" icon={<Send className="size-4" />} onClick={() => validate() && setConfirm(true)}>Submit evaluation</Button>
              )}
              {Object.keys(errors).length > 0 && <p role="alert" className="text-sm font-semibold text-[#b3261e]">{Object.keys(errors).length} criterion(s) need attention.</p>}
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Submit this evaluation?"
        description={`Weighted total ${total.toFixed(1)} / 100. After submitting, your scores lock; only an organizer can re-open them.`}
        confirmLabel="Submit evaluation"
        onConfirm={async () => {
          const r = await run("submit", () => api.submitEvaluation({ judgeId, submissionId: sub.id, scores, feedback, overall }), "Evaluation submitted");
          if (!r) return false;
          setLocked(true);
          setDirty(false);
        }}
      />
    </>
  );
}

function SaveIndicator({ s }: { s: { state: string; at?: string; msg?: string } }) {
  if (s.state === "saving") return <span className="inline-flex items-center gap-1 text-ink/60"><Loader2 className="size-3.5 animate-spin" />Saving…</span>;
  if (s.state === "error") return <span className="inline-flex items-center gap-1 font-semibold text-[#b3261e]" role="alert" title={s.msg}><CloudOff className="size-3.5" />Not saved — retrying on next change</span>;
  if (s.state === "saved") return <span className="inline-flex items-center gap-1 text-ink/60"><CheckCircle2 className="size-3.5" />Draft saved {fmtTimeOnly(s.at)}</span>;
  return <span className="text-ink/50">Autosaves as you score</span>;
}
