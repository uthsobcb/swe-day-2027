"use client";

import Link from "next/link";
import { ArrowRight, ClipboardCheck, ShieldAlert } from "lucide-react";
import { useSession } from "@/hooks/use-service";
import { Async, Button, Card, EmptyState, Notice, PageHeader, Progress, Stat, StatusPill } from "@/components/ui/app-kit";
import { evalLabel, evalState, useAssigned } from "@/features/judging/useAssigned";
import { fmtDateTime } from "@/lib/platform-utils";

export default function JudgeDashboard() {
  const { user } = useSession();
  const q = useAssigned();
  return (
    <>
      <PageHeader eyebrow="Judge portal" title={`Welcome, ${user?.name.split(" ").slice(-1)[0] ?? "judge"}`} description="Score your assigned submissions with the published rubric. Drafts autosave; submitted evaluations lock." />
      <Async q={q} empty={(a) => !a.length && <EmptyState title="No submissions assigned yet" icon={<ClipboardCheck className="size-5" />}>Organizers will assign submissions to you. You&apos;ll see them here.</EmptyState>}>
        {(items) => {
          const done = items.filter((i) => evalState(i.evaluation) === "submitted").length;
          const drafts = items.filter((i) => evalState(i.evaluation) === "draft").length;
          const corr = items.filter((i) => evalState(i.evaluation) === "correction_requested").length;
          const next = items.find((i) => evalState(i.evaluation) === "correction_requested") ?? items.find((i) => evalState(i.evaluation) === "draft") ?? items.find((i) => evalState(i.evaluation) === "not_started");
          const bySeg = Object.values(items.reduce<Record<string, typeof items>>((m, i) => ((m[i.segmentSlug] ??= []).push(i), m), {}));
          return (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Assigned" value={items.length} />
                <Stat label="Submitted" value={done} accent="bg-lime/40" />
                <Stat label="In progress" value={drafts} accent="bg-yellow/40" />
                <Stat label="Corrections" value={corr} accent={corr ? "bg-coral/25" : "bg-white"} />
              </div>
              <Card className="mt-5 flex flex-wrap items-center gap-4 p-5">
                <div className="min-w-48 flex-1">
                  <p className="text-sm font-semibold">{done} of {items.length} evaluated</p>
                  <Progress value={done} max={items.length} className="mt-2 h-3" label="Evaluation progress" />
                </div>
                {next ? <Button href={`/judge/evaluations/${next.id}`} icon={<ArrowRight className="size-4" />}>{evalState(next.evaluation) === "not_started" ? "Start next" : "Continue"}: {next.title}</Button> : <StatusPill status="completed" label="All done — thank you!" />}
              </Card>
              {corr > 0 && <Notice tone="warning" className="mt-5" title="Organizers asked for a correction">Re-open the evaluation, review your scores and submit again.</Notice>}
              <div className="mt-6 space-y-6">
                {bySeg.map((list) => (
                  <section key={list[0].segmentSlug} aria-labelledby={`seg-${list[0].segmentSlug}`}>
                    <h2 id={`seg-${list[0].segmentSlug}`} className="font-display mb-3 text-xl font-bold">{list[0].segment.name}</h2>
                    <ul className="grid gap-3 md:grid-cols-2">
                      {list.map((s) => {
                        const st = evalState(s.evaluation);
                        return (
                          <li key={s.id}>
                            <Link href={`/judge/evaluations/${s.id}`} className="flex items-center gap-3 rounded-2xl border border-ink/10 bg-white p-4 hover:border-ink/40">
                              <span className="min-w-0 flex-1">
                                <span className="block truncate font-semibold">{s.title}</span>
                                <span className="block font-mono text-xs text-ink/55">{s.ref} · {s.submittedAt ? fmtDateTime(s.submittedAt) : "—"}</span>
                              </span>
                              <StatusPill status={st === "draft" ? "pending" : st === "correction_requested" ? "correction_requested" : st} label={evalLabel[st]} />
                              <ArrowRight className="size-4 text-ink/40" aria-hidden />
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
              <Notice tone="info" className="mt-8" title="Conflict of interest">
                <span className="flex items-start gap-2"><ShieldAlert className="mt-0.5 size-4 shrink-0" />If you know a team personally or supervised the work, don&apos;t score it — tell the segment coordinator so it can be reassigned.</span>
              </Notice>
            </>
          );
        }}
      </Async>
    </>
  );
}
