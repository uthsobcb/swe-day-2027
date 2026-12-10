"use client";

import Link from "next/link";
import { useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, Eye, Gavel, MessageSquarePlus, RotateCcw, Undo2, XCircle } from "lucide-react";
import type { Evaluation, SubmissionStatus } from "@/types/platform";
import { api, type SubmissionRow } from "@/services";
import { useAction, useServiceQuery } from "@/hooks/use-service";
import { Async, Button, Card, CardHeader, ConfirmButton, EmptyState, Notice, StatusPill, inputCls, Avatar } from "@/components/ui/app-kit";
import { FormRenderer } from "@/features/forms/FormRenderer";
import { Gate } from "@/features/admin-competition/shared";
import { AssignJudges } from "@/features/admin-competition/AssignJudges";
import { fmtDateTime } from "@/lib/platform-utils";

export function View() {
  const { id } = useParams<{ id: string }>();
  const q = useServiceQuery(async () => {
    const rows = await api.listSubmissionsAdmin();
    const sub = rows.find((r) => r.id === id);
    if (!sub) return null;
    const [form, results, evals] = await Promise.all([
      api.getSubmissionForm(sub.segmentSlug, { draft: true }),
      api.getResults(sub.segmentSlug),
      Promise.all(sub.judges.map((j) => api.getEvaluation(j.id, sub.id))),
    ]);
    const fields = form?.publishedVersions.find((v) => v.version === sub.formVersion)?.fields ?? form?.fields ?? [];
    return { sub, fields, result: results.rows.find((r) => r.submissionId === sub.id) ?? null, evals: evals.filter(Boolean) as Evaluation[], rubric: results.rubric };
  }, [id]);
  return (
    <Gate perm="submissions.review">
      <Async q={q}>{(d) => (!d ? <EmptyState title="Submission not found" action={<Button href="/admin/submissions">Back to submissions</Button>} /> : <Detail {...d} />)}</Async>
    </Gate>
  );
}

function Detail({ sub, fields, result, evals, rubric }: { sub: SubmissionRow; fields: import("@/types/platform").SubmissionField[]; result: import("@/types/platform").Result | null; evals: Evaluation[]; rubric: import("@/types/platform").Rubric | null }) {
  const { run, pending } = useAction();
  const [note, setNote] = useState("");
  const [assigning, setAssigning] = useState(false);
  const [version, setVersion] = useState<number | null>(null);
  const shown = version != null ? sub.versions.find((v) => v.version === version) : null;
  const draft = sub.status === "draft" || sub.status === "not_started";

  const act = (status: SubmissionStatus, label: string, icon: React.ReactNode, variant: "success" | "secondary" | "danger" = "secondary", desc?: string) => (
    <ConfirmButton
      size="sm"
      variant={variant}
      icon={icon}
      disabled={sub.status === status || draft}
      className="justify-start"
      confirm={{ title: `${label}?`, description: desc ?? "The team or participant is notified with your reason.", requireReason: true, tone: variant === "danger" ? "danger" : "default", confirmLabel: label }}
      onConfirm={(reason) => run(status, () => api.setSubmissionStatus(sub.id, status, reason), `Marked ${status.replace("_", " ")}`)}
    >
      {label}
    </ConfirmButton>
  );

  const timeline = [
    ...sub.history.map((h) => ({ at: h.at, title: `${h.from ? `${h.from.replace("_", " ")} → ` : ""}${h.to.replace("_", " ")}`, by: h.by, reason: h.reason })),
    ...sub.versions.map((v) => ({ at: v.savedAt, title: `Version ${v.version} ${v.kind === "submitted" ? "submitted" : "draft saved"}`, by: "participant", reason: undefined as string | undefined })),
    ...sub.internalNotes.map((n) => ({ at: n.at, title: "Internal note", by: n.by, reason: n.text })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start gap-3">
        <Link href="/admin/submissions" className="rounded-full p-2 hover:bg-ink/5" aria-label="Back to submissions"><ArrowLeft className="size-5" /></Link>
        <div className="min-w-0 flex-1">
          <p className="mono-label text-blue">{sub.segmentName} · {sub.ref}</p>
          <h1 className="font-display text-3xl leading-tight font-bold">{sub.title || "Untitled"}</h1>
          <p className="mt-1 text-sm text-ink/60">{sub.ownerType === "team" ? "Team" : "Participant"}: <strong>{sub.ownerName}</strong> · Form v{sub.formVersion} · {sub.submittedAt ? `submitted ${fmtDateTime(sub.submittedAt)}` : "not submitted"}</p>
        </div>
        <StatusPill status={sub.status} className="text-sm" />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader
            title={shown ? `Version ${shown.version} (${shown.kind})` : "Submission content"}
            description="Read-only, rendered with the form version it was submitted against."
            action={sub.versions.length > 1 && (
              <select aria-label="View version" className={inputCls + " w-auto py-1.5"} value={version ?? ""} onChange={(e) => setVersion(e.target.value ? Number(e.target.value) : null)}>
                <option value="">Latest</option>
                {sub.versions.map((v) => <option key={v.version} value={v.version}>v{v.version} · {v.kind}</option>)}
              </select>
            )}
          />
          <div className="p-5">
            {draft && <Notice tone="warning" className="mb-4" title="Draft">This submission hasn&apos;t been submitted. Review actions unlock after submission.</Notice>}
            {fields.length ? <FormRenderer fields={fields} answers={shown?.answers ?? sub.answers} onChange={() => {}} disabled /> : <EmptyState title="No form for this segment" />}
          </div>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Review" />
            <div className="grid gap-2 p-4">
              {act("under_review", "Mark under review", <Eye className="size-4" />)}
              {act("accepted", "Accept", <CheckCircle2 className="size-4" />, "success")}
              {act("changes_requested", "Request changes", <Undo2 className="size-4" />, "secondary", "Submission re-opens for editing. Explain what needs to change.")}
              {act("rejected", "Reject", <XCircle className="size-4" />, "danger")}
            </div>
          </Card>

          <Card>
            <CardHeader title="Judges" action={<Button size="xs" variant="secondary" icon={<Gavel className="size-3.5" />} disabled={draft} onClick={() => setAssigning(true)}>Assign</Button>} />
            {sub.judges.length === 0 ? (
              <p className="p-4 text-sm text-ink/55">No judges assigned.</p>
            ) : (
              <ul className="divide-y divide-ink/5">
                {sub.judges.map((j) => {
                  const ev = evals.find((e) => e.judgeId === j.id);
                  const score = result?.judgeScores.find((s) => s.judgeId === j.id)?.total;
                  return (
                    <li key={j.id} className="flex items-center gap-3 px-4 py-3">
                      <Avatar name={j.name} size={32} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold">{j.name}</span>
                        <StatusPill status={ev?.status ?? "not_started"} label={ev ? undefined : "Not started"} />
                      </span>
                      <span className="font-display text-lg font-bold tabular-nums">{score ?? "—"}</span>
                      {ev?.status === "submitted" && (
                        <ConfirmButton size="xs" variant="ghost" aria-label={`Request correction from ${j.name}`} icon={<RotateCcw className="size-3.5" />}
                          confirm={{ title: `Request correction from ${j.name}?`, description: "Their evaluation re-opens for editing.", requireReason: true, confirmLabel: "Request correction" }}
                          onConfirm={(reason) => run("corr", () => api.requestEvaluationCorrection(ev.id, reason), "Correction requested")}>
                          {""}
                        </ConfirmButton>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {result && (
              <p className="border-t border-ink/10 px-4 py-3 text-sm">Aggregate (weighted): <strong className="tabular-nums">{result.aggregate ?? "—"}</strong>{!result.complete && <span className="text-ink/55"> · evaluations incomplete</span>}</p>
            )}
            {!rubric && <p className="border-t border-ink/10 px-4 py-3 text-xs text-ink/55">This segment has no rubric yet.</p>}
          </Card>

          <Card>
            <CardHeader title="Internal notes" description="Visible to staff only." />
            <div className="p-4">
              <textarea aria-label="New internal note" className={inputCls + " min-h-20"} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note for other reviewers…" />
              <Button size="sm" className="mt-2" icon={<MessageSquarePlus className="size-4" />} disabled={!note.trim()} loading={pending === "note"} onClick={async () => { if (await run("note", async () => { await api.addSubmissionNote(sub.id, note.trim()); return true; }, "Note added")) setNote(""); }}>Add note</Button>
            </div>
          </Card>

          <Card>
            <CardHeader title="Timeline" />
            <ol className="space-y-3 border-l-2 border-ink/10 p-4 pl-6 text-sm">
              {timeline.map((t, i) => (
                <li key={i} className="relative">
                  <span className="absolute top-1.5 -left-[1.35rem] size-2.5 rounded-full border-2 border-paper bg-blue" aria-hidden />
                  <p className="font-semibold capitalize">{t.title}</p>
                  <p className="text-xs text-ink/55">{t.by} · {fmtDateTime(t.at)}</p>
                  {t.reason && <p className="mt-0.5 text-ink/70">“{t.reason}”</p>}
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
      <AssignJudges open={assigning} onClose={() => setAssigning(false)} submissions={[sub]} />
    </>
  );
}
