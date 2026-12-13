"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2, CloudOff, ExternalLink, History, Loader2, Lock, Send, ShieldAlert, Terminal, Trophy, Users } from "lucide-react";
import type { AnswerValue, Attachment, Submission, SubmissionField, SubmissionForm } from "@/types/platform";
import { api, type ParticipantSegment, type SegmentView } from "@/services";
import { useServiceQuery, useSession } from "@/hooks/use-service";
import { Async, Avatar, Button, Card, CardHeader, Chip, EmptyState, Modal, Notice, StatusPill, inputCls } from "@/components/ui/app-kit";
import { toast } from "@/components/ui/toast";
import { FormRenderer, isLayoutField, isVisible, validateAnswers } from "@/features/forms/FormRenderer";
import { workflows } from "@/config";
import { cn } from "@/lib/accent";
import { fmtDateTime, fmtTimeOnly } from "@/lib/platform-utils";
import { Countdown, SegmentHeader, editableStates } from "@/features/portal-competition/shared";

type SubRow = Awaited<ReturnType<typeof api.getSubmissionsForParticipant>>[number];

export function View() {
  const { slug } = useParams<{ slug: string }>();
  const { participant } = useSession();
  const pid = participant?.id ?? "";
  const data = useServiceQuery(async () => {
    const [seg, segs, form, subs] = await Promise.all([api.getSegment(slug), api.getParticipantSegments(pid), api.getSubmissionForm(slug), api.getSubmissionsForParticipant(pid)]);
    return { seg, ps: segs.find((s) => s.slug === slug) ?? null, form, sub: subs.find((s) => s.segmentSlug === slug) ?? null };
  }, [slug, pid]);

  return (
    <Async q={data}>
      {({ seg, ps, form, sub }) => {
        if (!seg) return <EmptyState title="Segment not found" action={<Button href="/portal/submissions">Back to submissions</Button>}>There&apos;s no segment called “{slug}”.</EmptyState>;
        if (!ps) return <EmptyState title={`Register for ${seg.name} first`} action={<Button href={`/portal/segments/${slug}`}>Go to segment</Button>}>Only registered participants can submit.</EmptyState>;
        if (seg.admin.workflow === "sports") return <SportsHub ps={ps} />;
        if (seg.admin.workflow === "security-ctf") return <CtfHub ps={ps} />;
        if (seg.admin.workflow === "session") return <EmptyState title="No submission for this segment" action={<Button href={`/portal/segments/${slug}`}>Open workspace</Button>}>{seg.name} is a session. Just show up!</EmptyState>;
        if (seg.admin.teamBased && !ps.team)
          return (
            <>
              <Header seg={seg} />
              <EmptyState icon={<Users className="size-5" />} title="Join or create a team first" action={<Button href="/portal/teams">Go to teams</Button>}>Team submissions are shared by every member, so you need a team before you start.</EmptyState>
            </>
          );
        if (!form || !sub) return <><Header seg={seg} /><EmptyState title="Submission form not published yet">Organizers will publish the requirements here.</EmptyState></>;
        return <Editor key={slug} seg={seg} form={form} sub={sub} pid={pid} />;
      }}
    </Async>
  );
}

const isSecurity = (seg: SegmentView) => seg.admin.workflow === "security-bug";

function Header({ seg, sub }: { seg: SegmentView; sub?: SubRow }) {
  if (isSecurity(seg))
    return (
      <header className="relative mb-6 overflow-hidden rounded-3xl border-2 border-ink bg-navy p-6 font-mono text-paper shadow-[var(--shadow-hard)] sm:p-8">
        <div aria-hidden className="grid-paper pointer-events-none absolute inset-0 opacity-10" />
        <div className="relative">
          <p className="flex items-center gap-2 text-xs tracking-widest text-lime uppercase"><Terminal className="size-4" aria-hidden /> root@swe-day:~/bug-hunting$ submit --finding</p>
          <h1 className="font-display mt-2 text-3xl font-bold sm:text-5xl">{seg.name}</h1>
          <p className="mt-3 flex items-start gap-2 rounded-xl border border-lime/40 bg-lime/10 px-3 py-2 text-sm text-lime"><ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> Only test authorized competition assets. Out-of-scope testing is prohibited.</p>
          {sub && <div className="mt-3 flex flex-wrap items-center gap-3"><StatusPill status={sub.status} /><Countdown deadline={sub.deadline} className="text-paper [&_.text-ink\/55]:text-paper/60" /></div>}
        </div>
      </header>
    );
  return (
    <SegmentHeader seg={seg} eyebrow={`${workflows[seg.admin.workflow].label} · submission`}>
      {sub && <div className="mt-3 flex flex-wrap items-center gap-3"><StatusPill status={sub.status} />{sub.open && <Countdown deadline={sub.deadline} />}</div>}
    </SegmentHeader>
  );
}

const fmtAnswer = (v: AnswerValue | undefined) => {
  if (v == null || v === "") return "—";
  if (v === true) return "Confirmed";
  if (Array.isArray(v)) return v.length ? v.map((x) => (typeof x === "string" ? x : (x as Attachment).name)).join(", ") : "—";
  return String(v);
};

function Editor({ seg, form, sub, pid }: { seg: SegmentView; form: SubmissionForm; sub: SubRow; pid: string }) {
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>(sub.answers);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [save, setSave] = useState<{ state: "idle" | "saving" | "saved" | "error"; at?: string }>({ state: sub.versions.length ? "saved" : "idle", at: sub.versions.length ? sub.updatedAt : undefined });
  const [confirm, setConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<Submission | null>(null);
  const [snapshot, setSnapshot] = useState<Submission["versions"][number] | null>(null);
  const [unsubmitted, setUnsubmitted] = useState(!!sub.unsubmittedChanges);
  const editable = sub.open && editableStates.includes(sub.status);
  const noun = workflows[seg.admin.workflow].submissionNoun || "submission";

  const persist = async (a: Record<string, AnswerValue>) => {
    setSave({ state: "saving" });
    const s = await api.saveSubmissionDraft({ segmentSlug: seg.slug, participantId: pid, answers: a });
    setSave({ state: "saved", at: s.updatedAt });
    setUnsubmitted(!!s.unsubmittedChanges);
    setDirty(false);
    return s;
  };

  useEffect(() => {
    if (!dirty || !editable) return;
    const t = setTimeout(() => {
      persist(answers).catch((e: Error) => {
        setSave({ state: "error" });
        toast(`Autosave failed: ${e.message}`, "error");
      });
    }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, dirty, editable]);

  const change = (id: string, v: AnswerValue) => {
    setAnswers((a) => ({ ...a, [id]: v }));
    setDirty(true);
    if (errors[id]) setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== id)));
  };

  const trySubmit = () => {
    const errs = validateAnswers(form.fields, answers);
    setErrors(errs);
    if (Object.keys(errs).length) {
      toast(`${Object.keys(errs).length} field${Object.keys(errs).length === 1 ? " needs" : "s need"} attention.`, "error");
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setConfirm(true);
  };

  const submit = async () => {
    setSubmitting(true);
    try {
      const s = await persist(answers);
      const r = await api.submitProject(s.id, pid);
      setConfirm(false);
      setDone(r);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  if (done) return <Success seg={seg} sub={done} noun={noun} onBack={() => setDone(null)} />;

  const sec = isSecurity(seg);
  const summary = form.fields.filter((f) => !isLayoutField(f) && f.type !== "acknowledgement" && isVisible(f, answers));

  return (
    <>
      <Header seg={seg} sub={sub} />
      {!sub.open && <Notice tone="warning" title="Submissions are not open" className="mb-4">You can review what&apos;s saved, but changes are disabled.</Notice>}
      {sub.status === "changes_requested" && <Notice tone="warning" title="Changes requested" className="mb-4">{sub.history.at(-1)?.reason ?? "Organizers asked for changes. Update and resubmit."}</Notice>}
      {editable && unsubmitted && <Notice tone="warning" title="Changes not submitted" className="mb-4">Your saved edits aren&apos;t submitted yet. Organizers see your last submitted version until you resubmit.</Notice>}
      {sub.open && !editable && <Notice tone="info" title="Locked" className="mb-4">This {noun} is {sub.status.replace("_", " ")}. Editing is disabled while organizers review it.</Notice>}

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <Card className={cn("p-5 sm:p-7", sec && "border-2 border-navy font-mono [&_h3]:font-mono")}>
          {sub.ownerType === "team" && <p className="mb-5 flex items-center gap-2 text-sm text-ink/65"><Users className="size-4" aria-hidden /> Team submission. Every team member sees and edits the same draft.</p>}
          <FormRenderer fields={form.fields} answers={answers} onChange={change} errors={errors} disabled={!editable} onFileError={(m) => toast(m, "error")} />
        </Card>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <Card className="p-5">
            <p className="text-sm font-semibold" aria-live="polite">
              {save.state === "saving" ? <span className="flex items-center gap-2 text-ink/65"><Loader2 className="size-4 animate-spin" aria-hidden /> Saving draft…</span>
                : save.state === "error" ? <span className="flex items-center gap-2 text-[#b3261e]"><CloudOff className="size-4" aria-hidden /> Not saved</span>
                : dirty ? <span className="text-ink/65">Unsaved changes</span>
                : save.at ? <span className="flex items-center gap-2 text-[#2e7d32]"><CheckCircle2 className="size-4" aria-hidden /> Saved {fmtTimeOnly(save.at)}</span>
                : <span className="text-ink/55">Not started</span>}
            </p>
            {editable && (
              <div className="mt-4 flex flex-col gap-2">
                <Button variant="secondary" disabled={save.state === "saving"} onClick={() => persist(answers).then(() => toast("Draft saved", "success"), (e: Error) => { setSave({ state: "error" }); toast(e.message, "error"); })}>Save draft</Button>
                <Button variant={sec ? "primary" : "accent"} icon={<Send className="size-4" />} onClick={trySubmit}>
                  {["submitted", "resubmitted", "changes_requested"].includes(sub.status) ? "Resubmit" : `Submit ${noun}`}
                </Button>
              </div>
            )}
            {!editable && <p className="mt-3 flex items-center gap-2 text-sm text-ink/60"><Lock className="size-4" aria-hidden /> Read only</p>}
            {sub.ref !== "—" && <p className="mt-4 text-xs text-ink/55">Reference <span className="font-mono">{sub.ref}</span></p>}
            {sub.submittedAt && <p className="text-xs text-ink/55">Last submitted {fmtDateTime(sub.submittedAt)}</p>}
          </Card>

          <Card>
            <CardHeader title={<span className="flex items-center gap-2 text-base"><History className="size-4" aria-hidden /> Version history</span>} />
            {sub.versions.length ? (
              <ol className="max-h-80 divide-y divide-ink/10 overflow-y-auto">
                {[...sub.versions].reverse().slice(0, 15).map((v) => (
                  <li key={v.version} className="flex items-center justify-between gap-2 px-5 py-2.5 text-sm">
                    <span>
                      <span className="font-semibold">v{v.version}</span> <StatusPill status={v.kind} className="ml-1" />
                      <span className="block text-xs text-ink/55">{fmtDateTime(v.savedAt)}</span>
                    </span>
                    <Button size="xs" variant="ghost" onClick={() => setSnapshot(v)}>View</Button>
                  </li>
                ))}
              </ol>
            ) : <p className="px-5 py-4 text-sm text-ink/55">No saved versions yet.</p>}
          </Card>
        </aside>
      </div>

      <Modal
        open={confirm}
        onClose={() => !submitting && setConfirm(false)}
        title={`Submit your ${noun}?`}
        description={sub.ownerType === "team" ? "This submits for your whole team. You can update it until the deadline unless it goes under review." : "You can update it until the deadline unless it goes under review."}
        size="lg"
        footer={<><Button variant="secondary" disabled={submitting} onClick={() => setConfirm(false)}>Keep editing</Button><Button loading={submitting} icon={<Send className="size-4" />} onClick={submit}>Confirm & submit</Button></>}
      >
        <dl className="divide-y divide-ink/10 rounded-2xl border border-ink/10 bg-white text-sm">
          {summary.map((f) => (
            <div key={f.id} className="grid gap-1 px-4 py-2.5 sm:grid-cols-[180px_1fr]">
              <dt className="font-semibold text-ink/60">{f.label}</dt>
              <dd className="break-words whitespace-pre-line">{fmtAnswer(answers[f.id])}</dd>
            </div>
          ))}
        </dl>
      </Modal>

      <Modal open={!!snapshot} onClose={() => setSnapshot(null)} title={`Version ${snapshot?.version ?? ""}`} description={snapshot ? `${snapshot.kind === "submitted" ? "Submitted" : "Draft"} · ${fmtDateTime(snapshot.savedAt)} · read only` : undefined} size="lg">
        {snapshot && <FormRenderer fields={form.fields as SubmissionField[]} answers={snapshot.answers} onChange={() => {}} disabled />}
      </Modal>
    </>
  );
}

function Success({ seg, sub, noun, onBack }: { seg: SegmentView; sub: Submission; noun: string; onBack: () => void }) {
  const sec = isSecurity(seg);
  const colors = ["bg-yellow", "bg-lime", "bg-coral", "bg-violet", "bg-ice", "bg-blue"];
  return (
    <section aria-live="polite" className={cn("relative overflow-hidden rounded-3xl border-2 border-ink px-6 py-16 text-center shadow-[var(--shadow-hard)] sm:py-24", sec ? "bg-navy font-mono text-lime" : seg.slug === "ai-hackathon" ? "bg-blue text-paper" : "bg-yellow")}>
      <div aria-hidden className="pointer-events-none absolute inset-0 motion-reduce:hidden">
        {Array.from({ length: 28 }, (_, i) => (
          <span
            key={i}
            className={cn("enter-fly absolute size-3 rounded-sm border border-ink/40", colors[i % colors.length])}
            style={{ left: `${(i * 37) % 100}%`, top: `${(i * 53) % 90}%`, animationDelay: `${(i % 7) * 60}ms`, ["--fx" as string]: `${((i % 5) - 2) * 40}px`, ["--fy" as string]: "-120px", ["--fr" as string]: `${i * 40}deg` }}
          />
        ))}
      </div>
      <div className="relative">
        <CheckCircle2 className="mx-auto size-12" aria-hidden />
        <h1 className="font-display enter-pop mt-4 text-[clamp(2.8rem,10vw,7rem)] leading-[0.9] font-bold tracking-tight">{noun.toUpperCase()}<br />SUBMITTED.</h1>
        <p className="mx-auto mt-5 max-w-md text-lg opacity-85">{sub.title || seg.name} is in. Reference <span className="font-mono font-bold">{sub.ref}</span>.</p>
        <p className="mt-1 text-sm opacity-70">{sub.ownerType === "team" ? "Your teammates were notified." : "We'll let you know when review starts."}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-2">
          <Button variant={sec ? "success" : "accent"} href="/portal/submissions">All submissions</Button>
          <Button variant="secondary" onClick={onBack}>View submission</Button>
        </div>
      </div>
    </section>
  );
}

/* ───────── Sports ───────── */
function SportsHub({ ps }: { ps: ParticipantSegment }) {
  const [jersey, setJersey] = useState<Record<string, string>>({});
  const rounds = [8, 4, 2, 1];
  return (
    <>
      <SegmentHeader seg={ps} eyebrow="Tournament hub">
        <div className="mt-3 flex flex-wrap gap-2"><StatusPill status={ps.registration.status} />{ps.team && <StatusPill status={ps.team.status} />}</div>
      </SegmentHeader>
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <Card>
          <CardHeader title="Team roster" description={ps.team ? ps.team.name : "No team yet"} />
          {ps.team ? (
            <>
              <ul className="divide-y divide-ink/10">
                {ps.team.members.map((m) => (
                  <li key={m.participantId} className="flex items-center gap-3 px-5 py-2.5">
                    <Avatar name={m.name} size={30} />
                    <span className="flex-1 text-sm font-semibold">{m.name}{m.role === "leader" && <Chip className="ml-2 bg-yellow">Captain</Chip>}</span>
                    <label className="sr-only" htmlFor={`j-${m.participantId}`}>Jersey number for {m.name}</label>
                    <input id={`j-${m.participantId}`} inputMode="numeric" maxLength={2} placeholder="#" className={inputCls + " w-14 py-1.5 text-center font-mono"} value={jersey[m.participantId] ?? ""} onChange={(e) => setJersey((j) => ({ ...j, [m.participantId]: e.target.value.replace(/\D/g, "") }))} />
                  </li>
                ))}
              </ul>
              <p className="border-t border-ink/10 px-5 py-3 text-xs text-ink/55">Jersey numbers stay on this screen only (demo). Roster rules and squad sizes will be announced.</p>
            </>
          ) : <div className="p-5"><Button href="/portal/teams" size="sm">Create or join a team</Button></div>}
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Fixtures" />
            <div className="p-5"><Notice tone="info" title="Fixtures will be published">Match times, venues and opponents appear here after the draw.</Notice></div>
          </Card>
          <Card>
            <CardHeader title={<span className="flex items-center gap-2"><Trophy className="size-4" aria-hidden /> Bracket</span>} description="Placeholder. All slots are TBD until the draw." />
            <div className="overflow-x-auto p-5">
              <div className="flex min-w-[560px] gap-6" role="img" aria-label="Knockout bracket placeholder with 8 teams, all slots to be decided">
                {rounds.map((n, r) => (
                  <ol key={n} className="flex flex-1 flex-col justify-around gap-3">
                    <li className="mono-label text-center text-ink/50">{["Quarter-finals", "Semi-finals", "Final", "Champion"][r]}</li>
                    {Array.from({ length: n }, (_, i) => (
                      <li key={i} className={cn("rounded-lg border border-dashed border-ink/25 bg-paper px-3 py-2 text-center text-xs font-semibold text-ink/45", r === 3 && "border-solid border-ink bg-yellow/40 text-ink")}>TBD</li>
                    ))}
                  </ol>
                ))}
              </div>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

/* ───────── CTF ───────── */
function CtfHub({ ps }: { ps: ParticipantSegment }) {
  const rules = [
    "Attack only the challenge infrastructure listed on the competition platform.",
    "Never attack other teams, the scoring system, or university networks.",
    "Do not share flags or solutions between teams during the event.",
    "Report unintended vulnerabilities in the platform to the organizers.",
  ];
  return (
    <>
      <header className="relative mb-6 overflow-hidden rounded-3xl border-2 border-ink bg-navy p-6 font-mono text-paper shadow-[var(--shadow-hard)] sm:p-8">
        <p className="flex items-center gap-2 text-xs tracking-widest text-lime uppercase"><Terminal className="size-4" aria-hidden /> ctf --team-hub</p>
        <h1 className="font-display mt-2 text-3xl font-bold sm:text-5xl">{ps.name}</h1>
        <p className="mt-3 max-w-xl text-paper/75">Challenges will be hosted on the competition platform. Flags are not submitted in this portal.</p>
      </header>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Rules of engagement" description="Illustrative. Official rules will be published." />
          <ul className="space-y-2 p-5 text-sm">
            {rules.map((r) => <li key={r} className="flex gap-2"><ShieldAlert className="mt-0.5 size-4 shrink-0 text-[#b3261e]" aria-hidden />{r}</li>)}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Your team" action={ps.team && <StatusPill status={ps.team.status} />} />
          {ps.team ? (
            <ul className="divide-y divide-ink/10">
              {ps.team.members.map((m) => <li key={m.participantId} className="flex items-center gap-3 px-5 py-2.5 text-sm"><Avatar name={m.name} size={30} /><span className="flex-1 font-semibold">{m.name}</span>{m.role === "leader" && <Chip className="bg-yellow">Leader</Chip>}</li>)}
            </ul>
          ) : <div className="p-5"><Button href="/portal/teams" size="sm">Create or join a team</Button></div>}
          <div className="border-t border-ink/10 p-5">
            {ps.admin.externalUrl ? (
              <Button href={ps.admin.externalUrl} icon={<ExternalLink className="size-4" />}>Open competition platform</Button>
            ) : (
              <><Button disabled icon={<ExternalLink className="size-4" />}>Open competition platform</Button><p className="mt-2 text-xs text-ink/55">The platform link will be shared before the competition.</p></>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
