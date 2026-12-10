"use client";

import { useState } from "react";
import { Gavel } from "lucide-react";
import { api } from "@/services";
import { useServiceQuery } from "@/hooks/use-service";
import { Async, Avatar, Button, Card, Chip, EmptyState, PageHeader, Progress, Stat } from "@/components/ui/app-kit";
import { Gate } from "@/features/admin-competition/shared";
import { AssignJudges } from "@/features/admin-competition/AssignJudges";

export default function JudgesPage() {
  return <Gate perm="judges.assign"><Judges /></Gate>;
}

function Judges() {
  const q = useServiceQuery(() => Promise.all([api.listJudges(), api.listSubmissionsAdmin(), api.getSegments({ includeUnpublished: true })]), []);
  const [slug, setSlug] = useState<string | null>(null);
  return (
    <>
      <PageHeader eyebrow="Competitions" title="Judges" description="Workload and progress for every judge. Add judges in Staff & roles; scope them to segments in segment settings." />
      <Async q={q} empty={([j]) => !j.length && <EmptyState title="No judges yet">Add a judge from Staff & roles.</EmptyState>}>
        {([judges, subs, segs]) => {
          const name = (s: string) => segs.find((x) => x.slug === s)?.short ?? s;
          const assigned = judges.reduce((s, j) => s + j.assigned, 0);
          const completed = judges.reduce((s, j) => s + j.completed, 0);
          const unassignedBySeg = Object.entries(subs.filter((s) => !s.judges.length && !["draft", "not_started", "rejected"].includes(s.status)).reduce<Record<string, number>>((m, s) => ((m[s.segmentSlug] = (m[s.segmentSlug] ?? 0) + 1), m), {}));
          const pick = slug ? subs.filter((s) => s.segmentSlug === slug && !s.judges.length && !["draft", "not_started", "rejected"].includes(s.status)) : [];
          return (
            <>
              <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label="Judges" value={judges.length} />
                <Stat label="Assignments" value={assigned} />
                <Stat label="Completed" value={completed} hint={`${assigned ? Math.round((completed / assigned) * 100) : 0}%`} accent="bg-lime/40" />
                <Stat label="Pending" value={assigned - completed} accent="bg-yellow/40" />
              </div>
              {unassignedBySeg.length > 0 && (
                <Card className="mb-5 p-4">
                  <p className="text-sm font-semibold">Submissions waiting for judges</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {unassignedBySeg.map(([s, n]) => (
                      <Button key={s} size="sm" variant="secondary" icon={<Gavel className="size-4" />} onClick={() => setSlug(s)}>{name(s)}: assign {n}</Button>
                    ))}
                  </div>
                </Card>
              )}
              <ul className="grid gap-4 md:grid-cols-2">
                {judges.map((j) => (
                  <li key={j.userId}>
                    <Card className="p-5">
                      <div className="flex items-center gap-3">
                        <Avatar name={j.name} size={44} />
                        <div className="min-w-0 flex-1">
                          <p className="font-display text-lg font-bold">{j.name}</p>
                          <p className="text-sm text-ink/55">{j.organization || "—"}</p>
                        </div>
                        <span className="font-display text-2xl font-bold tabular-nums">{j.completed}<span className="text-base text-ink/40">/{j.assigned}</span></span>
                      </div>
                      <Progress value={j.completed} max={j.assigned || 1} className="mt-4" label={`${j.name} evaluation progress`} />
                      <div className="mt-3 flex flex-wrap gap-1.5">{j.segmentSlugs.length ? j.segmentSlugs.map((s) => <Chip key={s}>{name(s)}</Chip>) : <span className="text-xs text-ink/50">No segments scoped</span>}</div>
                    </Card>
                  </li>
                ))}
              </ul>
              <AssignJudges open={!!slug} onClose={() => setSlug(null)} submissions={pick.map((s) => ({ id: s.id, segmentSlug: s.segmentSlug, title: s.title }))} />
            </>
          );
        }}
      </Async>
    </>
  );
}
