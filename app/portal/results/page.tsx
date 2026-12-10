"use client";

import { Hourglass, Medal, Trophy } from "lucide-react";
import { api } from "@/services";
import { useServiceQuery, useSession } from "@/hooks/use-service";
import { Async, Card, EmptyState, PageHeader, StatusPill } from "@/components/ui/app-kit";
import { accentStyle } from "@/lib/accent";
import { round1 } from "@/lib/platform-utils";

export default function ResultsPage() {
  const { participant } = useSession();
  const pid = participant?.id ?? "";
  const q = useServiceQuery(() => api.getParticipantResults(pid), [pid]);
  return (
    <>
      <PageHeader eyebrow="Results" title="The verdict" description="Results appear only after organizers approve and publish them. Draft scores are never shown." />
      <Async q={q} empty={(d) => d.length === 0 && <EmptyState icon={<Trophy className="size-5" />} title="No competition entries">Results appear here for segments where you submitted work.</EmptyState>}>
        {(list) => (
          <ul className="grid gap-5 lg:grid-cols-2">
            {list.map(({ segment, submission, published, result, feedback }) => (
              <li key={submission.id}>
                <Card className="overflow-hidden">
                  <div className="flex items-center justify-between gap-3 px-5 py-3" style={accentStyle(segment.accent)}>
                    <span className="font-display font-bold">{segment.name}</span>
                    <StatusPill status={published ? "published" : "pending"} label={published ? "Published" : "Not yet published"} />
                  </div>
                  <div className="p-5">
                    <p className="font-semibold">{submission.title || "Untitled"} <span className="font-mono text-xs text-ink/50">{submission.ref}</span></p>
                    {!published || !result ? (
                      <p className="mt-4 flex items-center gap-2 text-sm text-ink/65"><Hourglass className="size-4" aria-hidden /> {published ? "Your entry wasn't ranked in the published results." : "Results not yet published. We'll notify you."}</p>
                    ) : (
                      <>
                        <div className="mt-4 flex flex-wrap items-end gap-6">
                          <div><p className="mono-label text-ink/50">Rank</p><p className="font-display text-5xl font-bold">{result.rank ? `#${result.rank}` : "—"}</p></div>
                          <div><p className="mono-label text-ink/50">Score</p><p className="font-display text-3xl font-bold tabular-nums">{round1(result.aggregate) ?? "—"}</p></div>
                          {result.award && <p className="flex items-center gap-2 rounded-full border-2 border-ink bg-yellow px-3 py-1 text-sm font-bold"><Medal className="size-4" aria-hidden /> {result.award}</p>}
                        </div>
                        {feedback.length > 0 ? (
                          <div className="mt-5 space-y-2">
                            <p className="text-sm font-bold">Judge feedback</p>
                            {feedback.map((f, i) => (
                              <blockquote key={f.id} className="rounded-xl border border-ink/10 bg-paper px-4 py-3 text-sm">
                                <span className="mono-label text-ink/50">Judge {i + 1}</span>
                                <p className="mt-1">{f.overall || "No written feedback."}</p>
                              </blockquote>
                            ))}
                          </div>
                        ) : <p className="mt-4 text-xs text-ink/55">Judge feedback hasn&apos;t been released.</p>}
                      </>
                    )}
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </Async>
    </>
  );
}
