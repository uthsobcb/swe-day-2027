"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { CheckCircle2, Circle, Clock } from "lucide-react";
import type { ParticipantSegment, SegmentView } from "@/services";
import type { SubmissionStatus } from "@/types/platform";
import { workflows } from "@/config";
import { accentStyle, cn } from "@/lib/accent";
import { fmtDateTime } from "@/lib/platform-utils";

/** Live clock, ticking every `ms`. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function Countdown({ deadline, className }: { deadline: string | null; className?: string }) {
  const now = useNow();
  if (!deadline) return <span className={cn("inline-flex items-center gap-1.5 text-sm text-ink/60", className)}><Clock className="size-4" aria-hidden /> Deadline to be announced</span>;
  const ms = new Date(deadline).getTime() - now;
  if (ms <= 0) return <span className={cn("inline-flex items-center gap-1.5 text-sm font-semibold text-[#b3261e]", className)}><Clock className="size-4" aria-hidden /> Deadline passed ({fmtDateTime(deadline)})</span>;
  const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60, s = Math.floor(ms / 1e3) % 60;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm", className)} title={fmtDateTime(deadline)}>
      <Clock className="size-4" aria-hidden />
      <span className="font-mono font-semibold tabular-nums" aria-label={`${d} days ${h} hours ${m} minutes left`}>{d}d {String(h).padStart(2, "0")}h {String(m).padStart(2, "0")}m {String(s).padStart(2, "0")}s</span>
      <span className="text-ink/55">left</span>
    </span>
  );
}

export function SegmentHeader({ seg, eyebrow, children, actions }: { seg: Pick<SegmentView, "name" | "accent" | "description" | "slug">; eyebrow?: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="relative mb-6 overflow-hidden rounded-3xl border-2 border-ink p-6 shadow-[var(--shadow-hard)] sm:p-8" style={accentStyle(seg.accent)}>
      <div aria-hidden className="halftone pointer-events-none absolute inset-y-0 right-0 w-1/2 opacity-20" />
      <div className="relative flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 max-w-2xl">
          {eyebrow && <p className="mono-label opacity-80">{eyebrow}</p>}
          <h1 className="font-display mt-1 text-3xl leading-[1.02] font-bold tracking-tight sm:text-5xl">{seg.name}</h1>
          {children}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </header>
  );
}

export const submittedStates: SubmissionStatus[] = ["submitted", "resubmitted", "under_review", "accepted", "evaluated", "rejected"];
export const editableStates: SubmissionStatus[] = ["not_started", "draft", "changes_requested", "submitted", "resubmitted"];

/** Everyone is in the cultural program; only those who start an entry are performing. */
export const onlyWatching = (ps: ParticipantSegment) => ps.admin.workflow === "cultural" && !ps.submission;

/** Derive journey step completion from workflow step labels. Heuristic over config-driven steps. */
export function journey(ps: ParticipantSegment, resultsPublished: boolean) {
  const steps = workflows[onlyWatching(ps) ? "session" : ps.admin.workflow].steps;
  const sub = ps.submission?.status;
  const regDone = ["registered", "approved", "completed"].includes(ps.registration.status);
  return steps.map((label) => {
    const l = label.toLowerCase();
    let done = false;
    if (l.startsWith("registration")) done = regDone;
    else if (l.includes("team") && (l.includes("formed") || l.includes("roster"))) done = !!ps.team;
    else if (l.includes("team approved")) done = ps.team?.status === "approved" || ps.team?.status === "locked";
    else if (l.includes("acknowledged")) done = ps.registration.rulesAcknowledged;
    else if (l.includes("submitted")) done = !!sub && submittedStates.includes(sub);
    else if (l.includes("evaluation") || l.includes("review completed") || l.includes("triaged") || l.includes("approved") || l.includes("audition")) done = sub === "evaluated" || sub === "accepted";
    else if (l.includes("results")) done = resultsPublished;
    else done = ps.registration.status === "completed";
    return { label, done };
  });
}

export function Journey({ steps }: { steps: { label: string; done: boolean }[] }) {
  const next = steps.findIndex((s) => !s.done);
  return (
    <ol className="space-y-1" aria-label="Your progress">
      {steps.map((s, i) => (
        <li key={s.label} className={cn("flex items-center gap-3 rounded-xl px-3 py-2 text-sm", i === next && "bg-yellow/40 font-semibold")}>
          {s.done ? <CheckCircle2 className="size-5 shrink-0 text-[#2e7d32]" aria-hidden /> : <Circle className="size-5 shrink-0 text-ink/30" aria-hidden />}
          <span className={cn(s.done && "text-ink/60")}>{s.label}</span>
          <span className="sr-only">{s.done ? "(done)" : i === next ? "(next step)" : "(to do)"}</span>
        </li>
      ))}
    </ol>
  );
}

export const kindLabel = (seg: SegmentView) => workflows[seg.admin.workflow].label;

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className="font-semibold text-blue underline-offset-2 hover:underline">{children}</Link>;
}
