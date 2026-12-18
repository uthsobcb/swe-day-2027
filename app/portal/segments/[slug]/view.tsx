"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { CalendarDays, FileText, Megaphone, ScrollText, Trophy, Users } from "lucide-react";
import type { WorkspaceTab } from "@/types/platform";
import { api, type ParticipantSegment } from "@/services";
import { useAction, useServiceQuery, useSession } from "@/hooks/use-service";
import { Async, Avatar, Button, Card, CardHeader, Chip, EmptyState, Notice, StatusPill, Tabs } from "@/components/ui/app-kit";
import { workflows } from "@/config";
import { getSegment } from "@/config/segments";
import { fmtTime, venueName } from "@/config/schedule";
import { fmtDateTime, round1 } from "@/lib/platform-utils";
import { Countdown, Journey, SegmentHeader, journey, kindLabel, onlyWatching } from "@/features/portal-competition/shared";

const tabMeta: Record<WorkspaceTab, { label: string; icon: typeof Users }> = {
  overview: { label: "Overview", icon: FileText },
  rules: { label: "Rules", icon: ScrollText },
  team: { label: "Team", icon: Users },
  submission: { label: "Submission", icon: FileText },
  announcements: { label: "Announcements", icon: Megaphone },
  schedule: { label: "Schedule", icon: CalendarDays },
  results: { label: "Results", icon: Trophy },
};

export function View() {
  const { slug } = useParams<{ slug: string }>();
  const { participant, user } = useSession();
  const pid = participant?.id ?? "";
  const data = useServiceQuery(async () => {
    const [mine, seg, results, anns] = await Promise.all([api.getParticipantSegments(pid), api.getSegment(slug), api.getParticipantResults(pid), api.getAnnouncementsFor(user?.id ?? "")]);
    return { ps: mine.find((m) => m.slug === slug) ?? null, seg, result: results.find((r) => r.segment.slug === slug) ?? null, anns: anns.filter((a) => a.segmentSlug === slug || a.audience === "all") };
  }, [pid, slug, user?.id]);

  return (
    <Async q={data}>
      {({ ps, seg, result, anns }) => {
        if (!seg) return <EmptyState title="Segment not found" action={<Button href="/portal/segments">Back to my segments</Button>}>There&apos;s no segment called “{slug}”.</EmptyState>;
        if (!ps) return <NotRegistered seg={seg} pid={pid} />;
        return <Workspace ps={ps} result={result} anns={anns} pid={pid} />;
      }}
    </Async>
  );
}

function NotRegistered({ seg, pid }: { seg: NonNullable<Awaited<ReturnType<typeof api.getSegment>>>; pid: string }) {
  const { run, pending } = useAction();
  return (
    <>
      <SegmentHeader seg={seg} eyebrow="Not registered">
        <p className="mt-2 max-w-xl opacity-85">{seg.description}</p>
      </SegmentHeader>
      <EmptyState
        title="You're not registered for this segment"
        action={seg.admin.registration === "open"
          ? <Button loading={pending === "r"} onClick={() => run("r", () => api.registerForSegment(pid, seg.slug), (x) => x.feeDue ? `Registered for ${seg.name}. Pay ৳${x.feeDue} from the Payment page to complete it.` : `Registered for ${seg.name}. Pending approval.`)}>Register for {seg.short}</Button>
          : <StatusPill status="closed" label="Registration not open" />}
      >
        Register to unlock your workspace: checklist, team, submission and schedule.
      </EmptyState>
    </>
  );
}

type ResultInfo = Awaited<ReturnType<typeof api.getParticipantResults>>[number] | null;

function Workspace({ ps, result, anns, pid }: { ps: ParticipantSegment; result: ResultInfo; anns: Awaited<ReturnType<typeof api.getAnnouncementsFor>>; pid: string }) {
  const wf = workflows[ps.admin.workflow];
  const [tab, setTab] = useState<WorkspaceTab>("overview");
  const { run, pending } = useAction();
  const steps = journey(ps, !!result?.published);
  const pub = getSegment(ps.slug);
  const segAnns = anns.filter((a) => a.segmentSlug === ps.slug);
  const hasForm = ["project", "research", "showcase", "security-bug", "cultural"].includes(ps.admin.workflow);

  return (
    <>
      <SegmentHeader seg={ps} eyebrow={`${kindLabel(ps)} · workspace`} actions={hasForm || ps.admin.workflow === "sports" || ps.admin.workflow === "security-ctf" ? <Button variant="primary" href={`/portal/submissions/${ps.slug}`}>{onlyWatching(ps) ? "I want to perform" : hasForm ? "Open submission" : "Competition hub"}</Button> : undefined}>
        <div className="mt-3 flex flex-wrap gap-2">
          <StatusPill status={ps.registration.status} />
          {ps.team && <Chip className="bg-white/70">Team: {ps.team.name}</Chip>}
          {ps.submission && <StatusPill status={ps.submission.status} />}
        </div>
      </SegmentHeader>

      <Tabs label={`${ps.name} sections`} value={tab} onChange={setTab} tabs={wf.tabs.map((t) => ({ id: t, label: tabMeta[t].label, count: t === "announcements" ? segAnns.length : undefined }))} className="mb-6" />

      <div role="tabpanel" aria-label={tabMeta[tab].label}>
        {tab === "overview" && (
          <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
            <Card>
              <CardHeader title="About" />
              <div className="space-y-4 p-5 text-sm">
                <p className="text-base">{ps.description}</p>
                {pub?.objectives?.length ? (
                  <ul className="list-disc space-y-1 pl-5 text-ink/75">{pub.objectives.map((o) => <li key={o}>{o}</li>)}</ul>
                ) : null}
                {onlyWatching(ps) && <Notice tone="info" title="Watch or perform">You&apos;re in, with nothing more to do if you&apos;re here to watch. Want to be on stage? Send your performance details for the organizers to review.</Notice>}
                <Notice tone="info" title="Details pending">Eligibility, format, team sizes, judging and prizes will be confirmed by the organizing committee.</Notice>
                {ps.admin.submissionDeadline !== undefined && hasForm && (
                  <p className="flex flex-wrap items-center gap-2"><strong>Submission deadline:</strong> <Countdown deadline={ps.admin.submissionDeadline} /></p>
                )}
              </div>
            </Card>
            <Card>
              <CardHeader title="Your checklist" description={wf.label} />
              <div className="p-3"><Journey steps={steps} /></div>
            </Card>
          </div>
        )}

        {tab === "rules" && (
          <Card>
            <CardHeader
              title="Rules & guidelines"
              action={ps.registration.rulesAcknowledged
                ? <StatusPill status="approved" label="Acknowledged" />
                : <Button size="sm" loading={pending === "ack"} onClick={() => run("ack", () => api.acknowledgeRules(pid, ps.slug), "Rules acknowledged")}>Acknowledge rules</Button>}
            />
            <div className="space-y-4 p-5 text-sm">
              <Notice tone="warning" title="Official rules not yet published">The complete rulebook will appear here. Acknowledging now confirms you&apos;ll follow the rules as published.</Notice>
              {ps.admin.workflow === "security-ctf" || ps.admin.workflow === "security-bug" ? (
                <Notice tone="danger" title="Only test authorized competition assets">Attacking anything outside the published scope is prohibited and leads to disqualification.</Notice>
              ) : null}
              {pub?.faqs.length ? (
                <div>
                  <h3 className="font-bold">FAQs</h3>
                  <dl className="mt-2 space-y-3">{pub.faqs.map((f) => <div key={f.q}><dt className="font-semibold">{f.q}</dt><dd className="text-ink/70">{f.a}</dd></div>)}</dl>
                </div>
              ) : null}
            </div>
          </Card>
        )}

        {tab === "team" && (
          ps.team ? (
            <Card>
              <CardHeader title={ps.team.name} description={`${ps.team.members.length} member${ps.team.members.length === 1 ? "" : "s"}`} action={<StatusPill status={ps.team.status} />} />
              <ul className="divide-y divide-ink/10">
                {ps.team.members.map((m) => (
                  <li key={m.participantId} className="flex items-center gap-3 px-5 py-3">
                    <Avatar name={m.name} size={34} />
                    <span className="flex-1 font-semibold">{m.name}</span>
                    {m.role === "leader" && <Chip className="bg-yellow">Leader</Chip>}
                  </li>
                ))}
              </ul>
              <div className="border-t border-ink/10 p-4"><Button variant="secondary" size="sm" href="/portal/teams">Manage team</Button></div>
            </Card>
          ) : (
            <EmptyState title="No team yet" action={<Button href="/portal/teams">Create or join a team</Button>}>
              {ps.admin.teamBased ? "This segment is team-based. Create a team or join one with an invitation code." : "This segment is individual."} {ps.admin.teamMax == null && "Team size limits will be announced."}
            </EmptyState>
          )
        )}

        {tab === "submission" && (
          <Card>
            <CardHeader title="Submission" action={<StatusPill status={ps.submission?.status ?? "not_started"} />} />
            <div className="space-y-3 p-5 text-sm">
              {ps.submission ? (
                <>
                  <p><strong>{ps.submission.title || "Untitled"}</strong> <span className="font-mono text-ink/55">{ps.submission.ref}</span></p>
                  <p className="text-ink/65">Last updated {fmtDateTime(ps.submission.updatedAt)} · {ps.submission.versions.length} saved version{ps.submission.versions.length === 1 ? "" : "s"}</p>
                </>
              ) : <p className="text-ink/65">{onlyWatching(ps) ? "Optional: only needed if you want to perform." : "You haven't started a submission."}</p>}
              <Countdown deadline={ps.admin.submissionDeadline} />
              <div><Button href={`/portal/submissions/${ps.slug}`}>{ps.submission ? "Open submission" : "Start submission"}</Button></div>
            </div>
          </Card>
        )}

        {tab === "announcements" && (
          segAnns.length ? (
            <ul className="space-y-3">
              {segAnns.map((a) => (
                <li key={a.id}>
                  <Card className="p-5">
                    <div className="flex flex-wrap items-center gap-2"><h3 className="font-bold">{a.title}</h3>{a.priority !== "normal" && <StatusPill status={a.priority} />}</div>
                    <p className="mt-1 text-sm text-ink/75">{a.message}</p>
                    <p className="mt-2 text-xs text-ink/50">{fmtDateTime(a.publishAt)}</p>
                  </Card>
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No announcements yet">Segment updates from coordinators will appear here.</EmptyState>
        )}

        {tab === "schedule" && (
          <Card>
            <CardHeader title="Segment schedule" description="Tentative — times and venues may change." />
            {ps.schedule.length ? (
              <ul className="divide-y divide-ink/10">
                {ps.schedule.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-5 py-3">
                    <span className="w-32 font-mono text-sm font-semibold">{fmtTime(e.start)}–{fmtTime(e.end)}</span>
                    <span className="flex-1 font-semibold">{e.title}</span>
                    <span className="text-sm text-ink/60">{e.venues.map(venueName).join(", ")}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="p-5 text-sm text-ink/65">Time slot to be announced.</p>}
          </Card>
        )}

        {tab === "results" && (
          result?.published && result.result ? (
            <Card className="p-6">
              <p className="mono-label text-blue">Published result</p>
              <p className="font-display mt-2 text-5xl font-bold">{result.result.rank ? `#${result.result.rank}` : "Unranked"}</p>
              <p className="mt-2 text-sm">Score {round1(result.result.aggregate) ?? "—"}{result.result.award && <> · <strong>{result.result.award}</strong></>}</p>
              <Button className="mt-4" variant="secondary" size="sm" href="/portal/results">See all results</Button>
            </Card>
          ) : <EmptyState icon={<Trophy className="size-5" />} title="Results not yet published">Results appear here once organizers approve and publish them.</EmptyState>
        )}
      </div>
    </>
  );
}
