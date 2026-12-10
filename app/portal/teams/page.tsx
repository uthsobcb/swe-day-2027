"use client";

import { useState } from "react";
import { Check, Copy, Crown, LogIn, Plus, UserPlus } from "lucide-react";
import { api, type TeamView } from "@/services";
import { useAction, useServiceQuery, useSession } from "@/hooks/use-service";
import { Async, Avatar, Button, Card, Chip, ConfirmButton, EmptyState, Field, Modal, Notice, PageHeader, StatusPill, inputCls } from "@/components/ui/app-kit";
import { accentStyle } from "@/lib/accent";
import { fmtDateTime } from "@/lib/platform-utils";
import { toast } from "@/components/ui/toast";

export default function TeamsPage() {
  const { participant } = useSession();
  const pid = participant?.id ?? "";
  const data = useServiceQuery(async () => {
    const [t, segs] = await Promise.all([api.getTeamsForParticipant(pid), api.getParticipantSegments(pid)]);
    return { ...t, creatable: segs.filter((s) => s.admin.teamBased && !s.team) };
  }, [pid]);
  const [create, setCreate] = useState(false);
  const [join, setJoin] = useState(false);

  return (
    <>
      <PageHeader
        eyebrow="Teams"
        title="Your squads"
        description="Create a team, invite teammates, or join with a code. Team size limits will be announced per segment."
        actions={
          <>
            <Button variant="secondary" icon={<LogIn className="size-4" />} onClick={() => setJoin(true)}>Join with code</Button>
            <Button variant="accent" icon={<Plus className="size-4" />} onClick={() => setCreate(true)}>Create team</Button>
          </>
        }
      />
      <Async q={data}>
        {({ teams, invitations, creatable }) => (
          <div className="space-y-8">
            {invitations.length > 0 && (
              <section aria-labelledby="inv-h">
                <h2 id="inv-h" className="font-display mb-3 text-lg font-bold">Invitations</h2>
                <ul className="grid gap-3 md:grid-cols-2">
                  {invitations.map((i) => <li key={i.id}><Invitation inv={i} /></li>)}
                </ul>
              </section>
            )}
            <section aria-labelledby="teams-h">
              <h2 id="teams-h" className="font-display mb-3 text-lg font-bold">My teams</h2>
              {teams.length ? (
                <ul className="grid gap-5 xl:grid-cols-2">{teams.map((t) => <li key={t.id}><TeamCard team={t} pid={pid} /></li>)}</ul>
              ) : (
                <EmptyState title="You're not in a team yet" action={<><Button onClick={() => setCreate(true)}>Create a team</Button><Button variant="secondary" onClick={() => setJoin(true)}>Join with code</Button></>}>
                  Team-based segments like the AI Hackathon, CTF and sports need a team.
                </EmptyState>
              )}
            </section>
            <CreateTeam open={create} onClose={() => setCreate(false)} pid={pid} segments={creatable} />
          </div>
        )}
      </Async>
      <JoinTeam open={join} onClose={() => setJoin(false)} pid={pid} />
    </>
  );
}

function Invitation({ inv }: { inv: Awaited<ReturnType<typeof api.getTeamsForParticipant>>["invitations"][number] }) {
  const { run, pending } = useAction();
  return (
    <Card className="flex flex-col gap-3 border-2 border-ink p-5 shadow-[var(--shadow-hard-sm)]">
      <div>
        <p className="mono-label text-blue">{inv.team.segment.name}</p>
        <p className="font-display text-xl font-bold">{inv.team.name}</p>
        <p className="text-sm text-ink/60">{inv.team.members.length} members · invited {fmtDateTime(inv.at)}</p>
      </div>
      <div className="flex gap-2">
        <Button size="sm" variant="success" loading={pending === "a"} onClick={() => run("a", () => api.respondToInvitation(inv.id, true), `You joined ${inv.team.name}`)}>Accept</Button>
        <Button size="sm" variant="secondary" loading={pending === "d"} onClick={() => run("d", () => api.respondToInvitation(inv.id, false), "Invitation declined")}>Decline</Button>
      </div>
    </Card>
  );
}

function TeamCard({ team, pid }: { team: TeamView; pid: string }) {
  const { run, pending } = useAction();
  const [invite, setInvite] = useState("");
  const [rename, setRename] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const leader = team.leaderId === pid;
  const locked = team.status === "locked" || team.status === "approved";
  const max = team.segment.admin.teamMax;

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 p-5" style={accentStyle(team.segment.accent)}>
        <div>
          <p className="mono-label opacity-75">{team.segment.name} · {team.ref}</p>
          {rename !== null ? (
            <form
              className="mt-1 flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (await run("rn", () => api.renameTeam(team.id, rename).then(() => true), "Team renamed")) setRename(null);
              }}
            >
              <label className="sr-only" htmlFor={`rn-${team.id}`}>Team name</label>
              <input id={`rn-${team.id}`} className={inputCls + " py-1.5"} value={rename} onChange={(e) => setRename(e.target.value)} autoFocus />
              <Button type="submit" size="sm" loading={pending === "rn"}>Save</Button>
              <Button size="sm" variant="ghost" onClick={() => setRename(null)}>Cancel</Button>
            </form>
          ) : (
            <h3 className="font-display text-2xl font-bold">{team.name}</h3>
          )}
        </div>
        <StatusPill status={team.status} />
      </div>
      <div className="space-y-5 p-5">
        {locked && <Notice tone="info" title={team.status === "locked" ? "Team locked" : "Team approved"}>Changes are disabled. Contact the segment coordinator if something needs fixing.</Notice>}
        {team.flagged && <Notice tone="warning" title="Flagged by organizers">{team.flagged}</Notice>}
        <div>
          <p className="mb-2 text-sm font-semibold">Members <span className="text-ink/50">· {team.members.length}{max != null ? ` of ${max}` : ""}</span></p>
          {max == null && <p className="mb-2 text-xs text-ink/55">Team size limits will be announced.</p>}
          <ul className="divide-y divide-ink/10 rounded-2xl border border-ink/10">
            {team.members.map((m) => (
              <li key={m.participantId} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                <Avatar name={m.name} size={32} />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{m.name}{m.participantId === pid && " (you)"}</span><span className="font-mono text-xs text-ink/50">{m.ref}</span></span>
                {m.role === "leader" && <Chip className="bg-yellow"><Crown className="size-3" aria-hidden /> Leader</Chip>}
                {leader && !locked && m.role !== "leader" && (
                  <span className="flex gap-1">
                    <ConfirmButton size="xs" variant="ghost" confirm={{ title: `Make ${m.name} the leader?`, description: "You'll become a regular member. Only the leader can invite and remove members." }} onConfirm={() => run("tl", () => api.transferLeadership(team.id, m.participantId), `${m.name} is now team leader`)}>Make leader</ConfirmButton>
                    <ConfirmButton size="xs" variant="ghost" confirm={{ title: `Remove ${m.name}?`, description: "They'll lose access to the team's submission.", tone: "danger", confirmLabel: "Remove" }} onConfirm={() => run("rm", () => api.removeTeamMember(team.id, m.participantId), `${m.name} removed`)}>Remove</ConfirmButton>
                  </span>
                )}
              </li>
            ))}
            {team.invitations.map((i) => (
              <li key={i.id} className="flex items-center gap-3 px-3 py-2.5 text-sm text-ink/60">
                <Avatar name={i.name} size={32} className="opacity-50" />
                <span className="flex-1">{i.name}</span>
                <StatusPill status="pending" label="Invited" />
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-paper px-4 py-3">
          <span className="text-sm text-ink/60">Invite code</span>
          <code className="font-mono font-bold tracking-wider">{team.code}</code>
          <Button
            size="xs"
            variant="secondary"
            icon={copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            onClick={async () => {
              try { await navigator.clipboard.writeText(team.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { toast("Couldn't copy. Select the code manually.", "error"); }
            }}
          >
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>

        {leader && !locked && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run("inv", () => api.inviteTeamMember(team.id, invite), "Invitation sent")) setInvite("");
            }}
          >
            <Field label="Invite by email or registration ref" htmlFor={`inv-${team.id}`} className="min-w-0 flex-1">
              <input id={`inv-${team.id}`} className={inputCls} placeholder="name@demo.swe-day.test or SWE27-R-0003" value={invite} onChange={(e) => setInvite(e.target.value)} />
            </Field>
            <Button type="submit" icon={<UserPlus className="size-4" />} loading={pending === "inv"} disabled={!invite.trim()}>Invite</Button>
          </form>
        )}

        <div className="flex flex-wrap gap-2 border-t border-ink/10 pt-4">
          {team.submission && <Button size="sm" variant="secondary" href={`/portal/submissions/${team.segmentSlug}`}>Team submission</Button>}
          {leader && !locked && <Button size="sm" variant="ghost" onClick={() => setRename(team.name)}>Rename</Button>}
          {leader && !locked && (
            <ConfirmButton size="sm" variant="danger" className="ml-auto" confirm={{ title: `Disband ${team.name}?`, description: "All members are removed and pending invitations revoked. This can't be undone.", tone: "danger", confirmLabel: "Disband team", typeToConfirm: team.name }} onConfirm={() => run("db", () => api.disbandTeam(team.id), "Team disbanded")}>
              Disband
            </ConfirmButton>
          )}
          {!leader && !locked && (
            <ConfirmButton size="sm" variant="danger" className="ml-auto" confirm={{ title: `Leave ${team.name}?`, description: "You'll need a new invitation to rejoin.", tone: "danger", confirmLabel: "Leave team" }} onConfirm={() => run("lv", () => api.leaveTeam(team.id, pid), `You left ${team.name}`)}>
              Leave team
            </ConfirmButton>
          )}
        </div>
      </div>
    </Card>
  );
}

function CreateTeam({ open, onClose, pid, segments }: { open: boolean; onClose: () => void; pid: string; segments: { slug: string; name: string }[] }) {
  const { run, pending } = useAction();
  const [seg, setSeg] = useState("");
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const segment = seg || segments[0]?.slug || "";
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create a team"
      description="You'll be the team leader. Share the invite code with teammates."
      footer={segments.length ? (
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button
            loading={pending === "c"}
            onClick={async () => {
              if (name.trim().length < 2) return setErr("Give your team a name.");
              const t = await run("c", () => api.createTeam({ segmentSlug: segment, name, description: desc, leaderId: pid }), (t) => `${t.name} created. Invite code ${t.code}`);
              if (t) { setName(""); setDesc(""); setErr(null); onClose(); }
            }}
          >
            Create team
          </Button>
        </>
      ) : undefined}
    >
      {segments.length ? (
        <div className="space-y-4">
          <Field label="Segment" htmlFor="ct-seg" required>
            <select id="ct-seg" className={inputCls} value={segment} onChange={(e) => setSeg(e.target.value)}>
              {segments.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
            </select>
          </Field>
          <Field label="Team name" htmlFor="ct-name" required error={err}>
            <input id="ct-name" className={inputCls} value={name} onChange={(e) => { setName(e.target.value); setErr(null); }} aria-invalid={!!err || undefined} maxLength={40} />
          </Field>
          <Field label="Description" htmlFor="ct-desc" hint="Optional. What are you building?">
            <textarea id="ct-desc" className={inputCls + " min-h-20"} value={desc} onChange={(e) => setDesc(e.target.value)} />
          </Field>
        </div>
      ) : (
        <EmptyState title="No eligible segments">Register for a team-based segment first. You can only be in one team per segment.</EmptyState>
      )}
    </Modal>
  );
}

function JoinTeam({ open, onClose, pid }: { open: boolean; onClose: () => void; pid: string }) {
  const { run, pending } = useAction();
  const [code, setCode] = useState("");
  const [preview, setPreview] = useState<TeamView | null>(null);
  const close = () => { setCode(""); setPreview(null); onClose(); };
  return (
    <Modal
      open={open}
      onClose={close}
      title="Join a team"
      description="Enter the invitation code your team leader shared."
      footer={
        <>
          <Button variant="secondary" onClick={close}>Cancel</Button>
          {preview ? (
            <Button loading={pending === "j"} onClick={async () => { if (await run("j", () => api.joinTeamByCode(code, pid), `You joined ${preview.name}`)) close(); }}>Join {preview.name}</Button>
          ) : (
            <Button loading={pending === "p"} disabled={code.trim().length < 4} onClick={async () => { const t = await run("p", () => api.previewTeamByCode(code)); if (t) setPreview(t); }}>Find team</Button>
          )}
        </>
      }
    >
      <Field label="Invitation code" htmlFor="jt-code" hint="Demo tip: the Null Pointers code is visible to Nadia (team leader).">
        <input id="jt-code" className={inputCls + " font-mono uppercase"} placeholder="JOIN-XXXXXX" value={code} onChange={(e) => { setCode(e.target.value); setPreview(null); }} autoComplete="off" />
      </Field>
      {preview && (
        <div className="mt-4 rounded-2xl border border-ink/15 bg-white p-4">
          <p className="mono-label text-blue">{preview.segment.name}</p>
          <p className="font-display text-xl font-bold">{preview.name}</p>
          <p className="text-sm text-ink/60">Led by {preview.members.find((m) => m.role === "leader")?.name} · {preview.members.length} members</p>
          <div className="mt-2"><StatusPill status={preview.status} /></div>
        </div>
      )}
    </Modal>
  );
}
