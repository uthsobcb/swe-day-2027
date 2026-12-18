"use client";

import Link from "next/link";
import { ArrowRight, Lock } from "lucide-react";
import { api } from "@/services";
import { useServiceQuery, useSession } from "@/hooks/use-service";
import { Async, Button, Chip, EmptyState, PageHeader, StatusPill } from "@/components/ui/app-kit";
import { accentStyle } from "@/lib/accent";
import { fmtDateTime } from "@/lib/platform-utils";
import { Countdown, editableStates } from "@/features/portal-competition/shared";

const statusCopy: Record<string, string> = {
  not_started: "Nothing saved yet.",
  draft: "Draft saved. Not visible to judges until you submit.",
  submitted: "Submitted. You can still update it until the deadline.",
  resubmitted: "Updated submission received.",
  under_review: "Under review. Editing is locked.",
  changes_requested: "Organizers asked for changes. Update and resubmit.",
  accepted: "Accepted.",
  evaluated: "Evaluation complete. Results will be announced.",
  rejected: "Not accepted.",
  closed: "Submission window closed.",
};

export default function SubmissionsPage() {
  const { participant } = useSession();
  const pid = participant?.id ?? "";
  const data = useServiceQuery(async () => {
    const [subs, segs] = await Promise.all([api.getSubmissionsForParticipant(pid), api.getParticipantSegments(pid)]);
    const hubs = segs.filter((s) => s.admin.workflow === "sports" || s.admin.workflow === "security-ctf");
    return { subs, hubs };
  }, [pid]);

  return (
    <>
      <PageHeader eyebrow="Submissions" title="Ship it." description="Drafts autosave. Team submissions are shared by every team member." />
      <Async q={data} empty={(d) => d.subs.length + d.hubs.length === 0 && (
        <EmptyState title="No submissions needed yet" action={<Button href="/portal/segments">Browse segments</Button>}>Register for a competition such as the AI Hackathon or Research Poster to submit work.</EmptyState>
      )}>
        {({ subs, hubs }) => (
          <div className="space-y-8">
            {subs.length > 0 && (
              <ul className="grid gap-4 lg:grid-cols-2">
                {subs.map((s) => {
                  const locked = !editableStates.includes(s.status) || !s.open;
                  return (
                    <li key={s.segmentSlug}>
                      <Link href={`/portal/submissions/${s.segmentSlug}`} className="group flex h-full flex-col overflow-hidden rounded-2xl border-2 border-ink bg-white shadow-[var(--shadow-hard-sm)] transition-shadow hover:shadow-[var(--shadow-hard)] motion-reduce:transition-none">
                        <div className="flex items-center justify-between gap-3 px-5 py-3" style={accentStyle(s.segment.accent)}>
                          <span className="font-display font-bold">{s.segment.name}</span>
                          <StatusPill status={s.status} />
                        </div>
                        <div className="flex flex-1 flex-col gap-2 p-5">
                          <p className="font-display text-xl font-bold">{s.title || "Untitled submission"}</p>
                          <p className="text-sm text-ink/65">{s.status === "not_started" && s.segment.admin.workflow === "cultural" ? "Optional: only needed if you want to perform." : statusCopy[s.status]}</p>
                          <div className="flex flex-wrap gap-2 text-xs">
                            {s.ref !== "—" && <Chip className="font-mono">{s.ref}</Chip>}
                            <Chip>{s.ownerType === "team" ? "Team submission" : "Individual"}</Chip>
                            {s.versions.length > 0 && <Chip>{s.versions.length} version{s.versions.length === 1 ? "" : "s"}</Chip>}
                            {s.versions.length > 0 && <Chip>Saved {fmtDateTime(s.updatedAt)}</Chip>}
                          </div>
                          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
                            {s.open ? <Countdown deadline={s.deadline} /> : <span className="flex items-center gap-1.5 text-sm text-ink/60"><Lock className="size-4" aria-hidden /> Submissions not open</span>}
                            <span className="flex items-center gap-1 text-sm font-semibold text-blue">
                              {locked ? "View" : s.status === "not_started" ? "Start" : "Continue"} <ArrowRight className="size-4 transition-transform group-hover:translate-x-1 motion-reduce:transition-none" aria-hidden />
                            </span>
                          </div>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            {hubs.length > 0 && (
              <section aria-labelledby="hubs-h">
                <h2 id="hubs-h" className="font-display mb-3 text-lg font-bold">Competition hubs</h2>
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {hubs.map((h) => (
                    <li key={h.slug}>
                      <Link href={`/portal/submissions/${h.slug}`} className="flex items-center justify-between gap-3 rounded-2xl border border-ink/15 bg-white p-4 hover:border-ink">
                        <span>
                          <span className="block font-bold">{h.name}</span>
                          <span className="text-sm text-ink/60">{h.admin.workflow === "sports" ? "Roster, fixtures & bracket" : "Team, rules of engagement"}</span>
                        </span>
                        <ArrowRight className="size-4" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </Async>
    </>
  );
}
