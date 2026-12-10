"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, CheckCircle2, EyeOff, Megaphone, RotateCcw, SlidersHorizontal, Trophy } from "lucide-react";
import type { Aggregation, Result, ResultSet, TieRule } from "@/types/platform";
import { api, type SegmentView } from "@/services";
import { useAction, useServiceQuery } from "@/hooks/use-service";
import { Async, Button, Card, CardHeader, ConfirmButton, ConfirmDialog, EmptyState, Field, Modal, Notice, PageHeader, StatusPill, inputCls } from "@/components/ui/app-kit";
import { Gate, awardLabels, keepOpenOnFail, useSegmentScope } from "@/features/admin-competition/shared";
import { cn } from "@/lib/accent";
import { fmtDateTime } from "@/lib/platform-utils";

export default function ResultsPage() {
  return <Gate perm="results.publish"><Results /></Gate>;
}

function Results() {
  const inScope = useSegmentScope();
  const segs = useServiceQuery(async () => {
    const all = await api.getSegments({ includeUnpublished: true });
    const rubrics = await Promise.all(all.map((s) => api.getRubric(s.slug)));
    return all.filter((s, i) => rubrics[i] && inScope(s.slug));
  }, []);
  const [slug, setSlug] = useState<string | null>(null);
  return (
    <>
      <PageHeader eyebrow="Competitions" title="Results" description="Aggregate judge scores, assign awards, and publish when approved. Draft results are never shown to participants." />
      <Async q={segs} empty={(s) => !s.length && <EmptyState title="No judged segments">Create a rubric for a segment to start collecting scores.</EmptyState>}>
        {(list) => {
          const current = list.find((s) => s.slug === slug) ?? list[0];
          return (
            <>
              <div role="tablist" aria-label="Segment" className="mb-5 flex flex-wrap gap-2">
                {list.map((s) => (
                  <button key={s.slug} role="tab" aria-selected={s.slug === current.slug} onClick={() => setSlug(s.slug)} className={cn("rounded-full border px-4 py-1.5 text-sm font-semibold", s.slug === current.slug ? "border-ink bg-ink text-paper" : "border-ink/20 bg-white hover:border-ink/50")}>
                    {s.short}
                  </button>
                ))}
              </div>
              <SegmentResults key={current.slug} seg={current} />
            </>
          );
        }}
      </Async>
    </>
  );
}

function SegmentResults({ seg }: { seg: SegmentView }) {
  const q = useServiceQuery(() => api.getResults(seg.slug), [seg.slug]);
  const { run, pending } = useAction();
  const [adjust, setAdjust] = useState<Result | null>(null);
  const [breakdown, setBreakdown] = useState<Result | null>(null);
  return (
    <Async q={q}>
      {({ set, rows, rubric }) => {
        const incomplete = rows.filter((r) => !r.complete);
        const locked = set.status === "published";
        const patch = (p: Partial<Pick<ResultSet, "aggregation" | "tieRule" | "awards" | "feedbackReleased">>, msg: string) => run("patch", () => api.updateResultSet(seg.slug, p), msg);
        return (
          <div className="space-y-5">
            {/* Workflow */}
            <Card className="flex flex-wrap items-center gap-3 p-4">
              <ol className="flex flex-wrap items-center gap-2 text-sm" aria-label="Results workflow">
                {(["draft", "approved", "published"] as const).map((s, i) => (
                  <li key={s} className="flex items-center gap-2">
                    {i > 0 && <span className="h-px w-6 bg-ink/20" aria-hidden />}
                    <span aria-current={set.status === s ? "step" : undefined} className={cn("rounded-full px-3 py-1 font-semibold capitalize", set.status === s ? "bg-ink text-paper" : "bg-ink/5 text-ink/50")}>{s}</span>
                  </li>
                ))}
              </ol>
              <div className="ml-auto flex flex-wrap gap-2">
                {set.status === "draft" && (
                  <ConfirmButton size="sm" variant="success" icon={<CheckCircle2 className="size-4" />} disabled={incomplete.length > 0 || rows.length === 0} title={incomplete.length ? "Resolve missing evaluations first" : undefined}
                    confirm={{ title: "Approve results?", description: "Approved results can be published. Changing rules or awards returns them to draft.", requireReason: true, confirmLabel: "Approve" }}
                    onConfirm={(reason) => run("approve", () => api.setResultStatus(seg.slug, "approved", reason), "Results approved")}>
                    Approve
                  </ConfirmButton>
                )}
                {set.status === "approved" && (
                  <>
                    <ConfirmButton size="sm" variant="secondary" icon={<RotateCcw className="size-4" />} confirm={{ title: "Return to draft?", requireReason: true, confirmLabel: "Return to draft" }} onConfirm={(reason) => run("draft", () => api.setResultStatus(seg.slug, "draft", reason), "Back to draft")}>Back to draft</ConfirmButton>
                    <ConfirmButton size="sm" variant="accent" icon={<Megaphone className="size-4" />}
                      confirm={{ title: `Publish ${seg.name} results?`, description: "Participants see rankings and awards immediately and get notified. Publishing is public.", tone: "danger", requireReason: true, typeToConfirm: "PUBLISH", confirmLabel: "Publish results" }}
                      onConfirm={(reason) => run("publish", () => api.setResultStatus(seg.slug, "published", reason), "Results published")}>
                      Publish
                    </ConfirmButton>
                  </>
                )}
                {set.status === "published" && (
                  <ConfirmButton size="sm" variant="danger" icon={<EyeOff className="size-4" />} confirm={{ title: "Unpublish results?", description: "Participants will no longer see results. Use for corrections.", tone: "danger", requireReason: true, confirmLabel: "Unpublish" }}
                    onConfirm={(reason) => run("unpub", () => api.setResultStatus(seg.slug, "approved", reason), "Results unpublished")}>
                    Unpublish
                  </ConfirmButton>
                )}
              </div>
              {set.publishedAt && set.status === "published" && <p className="w-full text-xs text-ink/55">Published {fmtDateTime(set.publishedAt)}</p>}
            </Card>
            {incomplete.length > 0 && <Notice tone="warning" title={`${incomplete.length} submission(s) missing evaluations`}>Approval is blocked until every assigned judge submits. Assign judges or request evaluations from the Submissions page.</Notice>}

            <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
              <Card className="overflow-hidden">
                <CardHeader
                  title="Scores"
                  description={rubric ? `Rubric v${rubric.version} · ${rubric.criteria.length} criteria` : "No rubric"}
                  action={
                    <div className="flex flex-wrap items-end gap-2">
                      <Field label="Aggregation" htmlFor="agg" className="space-y-1">
                        <select id="agg" disabled={locked} className={inputCls + " w-auto py-1.5"} value={set.aggregation} onChange={(e) => patch({ aggregation: e.target.value as Aggregation }, "Aggregation updated")}>
                          <option value="weighted_mean">Weighted mean (0–100)</option><option value="mean">Mean raw total</option><option value="sum">Sum of raw totals</option>
                        </select>
                      </Field>
                      <Field label="Ties" htmlFor="tie" className="space-y-1">
                        <select id="tie" disabled={locked} className={inputCls + " w-auto py-1.5"} value={set.tieRule} onChange={(e) => patch({ tieRule: e.target.value as TieRule }, "Tie rule updated")}>
                          <option value="shared_rank">Share the rank</option><option value="highest_max_criterion">Break by top-weighted criterion</option>
                        </select>
                      </Field>
                    </div>
                  }
                />
                {rows.length === 0 ? <div className="p-5"><EmptyState title="No submissions to rank yet" /></div> : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px] text-sm">
                      <caption className="sr-only">{seg.name} scores</caption>
                      <thead className="bg-paper text-left text-xs font-bold tracking-wide text-ink/55 uppercase">
                        <tr><th className="px-3 py-2">Rank</th><th className="px-3 py-2">Submission</th><th className="px-3 py-2">Judges</th><th className="px-3 py-2 text-right">Score</th><th className="px-3 py-2">Award</th><th className="px-3 py-2"><span className="sr-only">Actions</span></th></tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => {
                          const adj = set.adjustments.filter((a) => a.submissionId === r.submissionId).reduce((s, a) => s + a.delta, 0);
                          return (
                            <tr key={r.submissionId} className="border-t border-ink/5">
                              <td className="font-display px-3 py-2.5 text-xl font-bold tabular-nums">{r.rank ?? "—"}</td>
                              <td className="px-3 py-2.5"><Link href={`/admin/submissions/${r.submissionId}`} className="font-semibold hover:underline">{r.title}</Link><span className="block text-xs text-ink/55">{r.ownerName}</span></td>
                              <td className="px-3 py-2.5">
                                <button onClick={() => setBreakdown(r)} className="flex flex-wrap gap-1 text-left" aria-label={`Judge breakdown for ${r.title}`}>
                                  {r.judgeScores.length ? r.judgeScores.map((j) => <span key={j.judgeId} className={cn("rounded px-1.5 text-xs tabular-nums", j.total == null ? "bg-coral/25" : "bg-ink/5")}>{j.total ?? "pending"}</span>) : <span className="text-xs text-[#b3261e]">no judges</span>}
                                </button>
                                {!r.complete && <span className="mt-0.5 flex items-center gap-1 text-xs text-[#b3261e]"><AlertTriangle className="size-3" /> incomplete</span>}
                              </td>
                              <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{r.aggregate ?? "—"}{adj !== 0 && <span className="block text-xs text-ink/50">{adj > 0 ? "+" : ""}{adj} adj.</span>}</td>
                              <td className="px-3 py-2.5">
                                <select aria-label={`Award for ${r.title}`} disabled={locked} className={inputCls + " w-auto py-1 text-xs"} value={set.awards[r.submissionId] ?? ""}
                                  onChange={(e) => { const awards = { ...set.awards }; if (e.target.value) awards[r.submissionId] = e.target.value; else delete awards[r.submissionId]; patch({ awards }, "Award updated"); }}>
                                  <option value="">—</option>{awardLabels.map((a) => <option key={a}>{a}</option>)}
                                </select>
                              </td>
                              <td className="px-3 py-2.5"><Button size="xs" variant="ghost" icon={<SlidersHorizontal className="size-3.5" />} disabled={locked} onClick={() => setAdjust(r)}>Adjust</Button></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink/10 px-5 py-3 text-sm">
                  <label className="flex items-center gap-2 font-semibold"><input type="checkbox" className="size-4 accent-blue" checked={set.feedbackReleased} disabled={pending === "patch"} onChange={(e) => patch({ feedbackReleased: e.target.checked }, e.target.checked ? "Judge feedback will be visible once published" : "Feedback hidden")} /> Release judge feedback to participants</label>
                  <span className="text-xs text-ink/55">Awards are labels only. No prizes have been announced.</span>
                </div>
                {set.adjustments.length > 0 && (
                  <details className="border-t border-ink/10 px-5 py-3 text-sm">
                    <summary className="cursor-pointer font-semibold">Adjustment log ({set.adjustments.length})</summary>
                    <ul className="mt-2 space-y-1">{set.adjustments.map((a, i) => <li key={i}><strong>{a.delta > 0 ? "+" : ""}{a.delta}</strong> · {rows.find((r) => r.submissionId === a.submissionId)?.title} · {a.by}, {fmtDateTime(a.at)} — “{a.reason}”</li>)}</ul>
                  </details>
                )}
              </Card>
              <Leaderboard seg={seg} rows={rows} set={set} />
            </div>
            <AdjustModal r={adjust} onClose={() => setAdjust(null)} onSubmit={(delta, reason) => keepOpenOnFail(run("adj", async () => { await api.adjustScore(seg.slug, adjust!.submissionId, delta, reason); return true as const; }, "Score adjusted"))} />
            {breakdown && <Breakdown r={breakdown} onClose={() => setBreakdown(null)} />}
          </div>
        );
      }}
    </Async>
  );
}

function Leaderboard({ seg, rows, set }: { seg: SegmentView; rows: Result[]; set: ResultSet }) {
  const published = set.status === "published";
  const top = rows.filter((r) => r.rank != null).slice(0, 5);
  return (
    <div className="relative h-fit overflow-hidden rounded-3xl border-2 border-ink bg-navy p-6 text-paper shadow-[var(--shadow-hard)]">
      {!published && <div aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center"><p className="font-display rotate-[-20deg] text-5xl font-bold text-paper/10">PREVIEW</p></div>}
      <p className={cn("inline-block rounded-full px-3 py-1 text-xs font-bold", published ? "bg-lime text-ink" : "bg-yellow text-ink")}>{published ? "LIVE · Public" : "PREVIEW — not public"}</p>
      <p className="font-display mt-4 text-4xl leading-none font-bold tracking-tight">{seg.short}<br /><span className="text-yellow">Leaderboard</span></p>
      <ol className="mt-6 space-y-3">
        {top.length === 0 && <li className="text-paper/60">No ranked submissions yet.</li>}
        {top.map((r) => (
          <li key={r.submissionId} className="flex items-center gap-4">
            <span className={cn("font-display grid size-11 shrink-0 place-items-center rounded-full text-xl font-bold", r.rank === 1 ? "bg-yellow text-ink" : "bg-paper/10")}>{r.rank}</span>
            <span className="min-w-0 flex-1"><span className="block truncate font-bold">{r.title}</span><span className="block truncate text-sm text-paper/60">{r.ownerName}</span></span>
            <span className="text-right">
              <span className="font-display block text-lg font-bold tabular-nums">{r.aggregate}</span>
              {set.awards[r.submissionId] && <span className="flex items-center gap-1 text-xs text-yellow"><Trophy className="size-3" />{set.awards[r.submissionId]}</span>}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function AdjustModal({ r, onClose, onSubmit }: { r: Result | null; onClose: () => void; onSubmit: (delta: number, reason: string) => Promise<boolean> }) {
  const [delta, setDelta] = useState(0);
  return (
    <ConfirmDialog
      open={!!r}
      onClose={() => { setDelta(0); onClose(); }}
      title={`Adjust score: ${r?.title ?? ""}`}
      description="Adjustments are added to the aggregate, logged with your name and reason, and return results to draft."
      requireReason
      confirmLabel="Apply adjustment"
      details={
        <Field label="Points to add (negative to deduct)" htmlFor="adj-d">
          <input id="adj-d" type="number" step={0.5} className={inputCls} value={delta} onChange={(e) => setDelta(Number(e.target.value))} />
        </Field>
      }
      onConfirm={(reason) => (delta === 0 ? false : onSubmit(delta, reason))}
    />
  );
}

function Breakdown({ r, onClose }: { r: Result; onClose: () => void }) {
  const { run } = useAction();
  const q = useServiceQuery(() => Promise.all(r.judgeScores.map((j) => api.getEvaluation(j.judgeId, r.submissionId))), [r.submissionId]);
  return (
    <Modal open onClose={onClose} title={r.title} description={`Judge breakdown · ${r.ownerName}`}>
      <Async q={q}>
        {(evs) => (
          <ul className="divide-y divide-ink/10">
            {r.judgeScores.map((j, i) => {
              const ev = evs[i];
              return (
                <li key={j.judgeId} className="flex items-center gap-3 py-3">
                  <span className="flex-1"><span className="block font-semibold">{j.judgeName}</span><StatusPill status={ev?.status ?? "not_started"} /></span>
                  <span className="font-display text-xl font-bold tabular-nums">{j.total ?? "—"}</span>
                  {ev?.status === "submitted" && (
                    <ConfirmButton size="xs" variant="secondary" confirm={{ title: `Request correction from ${j.judgeName}?`, description: "Their evaluation re-opens for editing and the score is excluded until resubmitted.", requireReason: true, confirmLabel: "Request correction" }}
                      onConfirm={(reason) => run("corr", () => api.requestEvaluationCorrection(ev.id, reason), "Correction requested")}>
                      Request correction
                    </ConfirmButton>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Async>
    </Modal>
  );
}
