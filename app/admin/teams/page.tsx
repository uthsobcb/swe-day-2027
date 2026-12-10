"use client";

import { useMemo, useState } from "react";
import { Flag, Lock, ShieldCheck, Undo2, XCircle } from "lucide-react";
import type { TeamStatus } from "@/types/platform";
import { api, type TeamView } from "@/services";
import { useAction, useServiceQuery } from "@/hooks/use-service";
import { Async, Avatar, Button, ConfirmButton, ConfirmDialog, Modal, PageHeader, StatusPill, Stat } from "@/components/ui/app-kit";
import { DataTable, col } from "@/components/tables/DataTable";
import { Gate, useSegmentScope } from "@/features/admin-competition/shared";
import { fmtDateTime } from "@/lib/platform-utils";

type Row = TeamView & { leaderName: string; segmentName: string; size: number };
const h = col<Row>();
const statuses: TeamStatus[] = ["forming", "complete", "approved", "correction_requested", "locked", "disbanded"];

export default function TeamsPage() {
  return <Gate perm="segments.manage"><Teams /></Gate>;
}

function Teams() {
  const q = useServiceQuery(() => api.listTeamsAdmin(), []);
  const inScope = useSegmentScope();
  const [open, setOpen] = useState<string | null>(null);
  const { run } = useAction();

  const columns = useMemo(() => [
    h.accessor("ref", { header: "Ref", cell: (i) => <span className="font-mono text-xs">{i.getValue()}</span> }),
    h.accessor("name", { header: "Team", cell: (i) => <button className="text-left font-semibold hover:underline" onClick={(e) => { e.stopPropagation(); setOpen(i.row.original.id); }}>{i.getValue()}{i.row.original.flagged && <Flag className="ml-1.5 inline size-3.5 text-[#b3261e]" aria-label="Flagged" />}</button> }),
    h.accessor("segmentName", { header: "Segment", filterFn: "equalsString" }),
    h.accessor("leaderName", { header: "Leader" }),
    h.accessor("size", { header: "Members", cell: (i) => <span className="tabular-nums">{i.getValue()}</span> }),
    h.accessor("status", { header: "Status", filterFn: "equalsString", cell: (i) => <StatusPill status={i.getValue()} /> }),
    h.accessor((r) => (r.flagged ? "Flagged" : ""), { id: "flag", header: "Flag", filterFn: "equalsString", cell: (i) => i.getValue() && <StatusPill tone="danger" label="Flagged" /> }),
  ], []);

  return (
    <>
      <PageHeader eyebrow="Competitions" title="Teams" description="Review team rosters, approve eligible teams and lock them after deadlines." />
      <Async q={q}>
        {(teams) => {
          const rows: Row[] = teams.filter((t) => inScope(t.segmentSlug)).map((t) => ({ ...t, leaderName: t.members.find((m) => m.participantId === t.leaderId)?.name ?? "—", segmentName: t.segment?.short ?? t.segmentSlug, size: t.members.length }));
          const team = rows.find((r) => r.id === open);
          return (
            <>
              <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label="Active teams" value={rows.length} />
                <Stat label="Awaiting approval" value={rows.filter((r) => r.status === "complete").length} accent="bg-yellow/40" />
                <Stat label="Approved" value={rows.filter((r) => r.status === "approved").length} />
                <Stat label="Flagged" value={rows.filter((r) => r.flagged).length} accent={rows.some((r) => r.flagged) ? "bg-coral/25" : "bg-white"} />
              </div>
              <DataTable
                label="Teams"
                data={rows}
                columns={columns}
                getRowId={(r) => r.id}
                searchPlaceholder="Search team, leader, ref…"
                exportName="teams"
                exportRow={(r) => ({ ref: r.ref, team: r.name, segment: r.segmentName, leader: r.leaderName, members: r.members.map((m) => m.name).join("; "), status: r.status, flagged: r.flagged ?? "" })}
                onRowClick={(r) => setOpen(r.id)}
                filters={[
                  { columnId: "segmentName", label: "Segment", options: [...new Set(rows.map((r) => r.segmentName))].sort().map((s) => ({ value: s, label: s })) },
                  { columnId: "status", label: "Status", options: statuses.map((s) => ({ value: s, label: s.replace("_", " ") })) },
                  { columnId: "flag", label: "Flag", options: [{ value: "Flagged", label: "Flagged only" }] },
                ]}
                bulkActions={(sel, clear) => (
                  <ConfirmButton size="xs" variant="success" confirm={{ title: `Approve ${sel.length} teams?`, description: "Members are notified.", requireReason: true, confirmLabel: "Approve" }}
                    onConfirm={async (reason) => { for (const t of sel) await run("bulk", () => api.setTeamStatus(t.id, "approved", reason)); clear(); }}>
                    Approve
                  </ConfirmButton>
                )}
              />
              {team && <TeamDetail team={team} onClose={() => setOpen(null)} />}
            </>
          );
        }}
      </Async>
    </>
  );
}

function TeamDetail({ team, onClose }: { team: Row; onClose: () => void }) {
  const { run } = useAction();
  const [flagging, setFlagging] = useState(false);
  const action = (status: TeamStatus, label: string, icon: React.ReactNode, tone: "danger" | "default" = "default", variant: "success" | "secondary" | "danger" = "secondary") => (
    <ConfirmButton
      size="sm"
      variant={variant}
      icon={icon}
      disabled={team.status === status}
      confirm={{ title: `${label}: ${team.name}?`, description: status === "disbanded" ? "Members are removed and pending invitations revoked. This can't be undone in the demo." : "Team members are notified with your reason.", requireReason: true, tone, confirmLabel: label, typeToConfirm: status === "disbanded" ? team.name : undefined }}
      onConfirm={(reason) => run(status, () => api.setTeamStatus(team.id, status, reason), `Team ${status.replace("_", " ")}`)}
    >
      {label}
    </ConfirmButton>
  );
  return (
    <Modal open onClose={onClose} size="lg" title={team.name} description={<>{team.ref} · {team.segment?.name} · <StatusPill status={team.status} /></>}
      footer={<>
        {action("approved", "Approve", <ShieldCheck className="size-4" />, "default", "success")}
        {action("correction_requested", "Request correction", <Undo2 className="size-4" />)}
        {action("locked", "Lock", <Lock className="size-4" />)}
        {action("disbanded", "Disband", <XCircle className="size-4" />, "danger", "danger")}
        <Button size="sm" variant="ghost" icon={<Flag className="size-4" />} onClick={() => setFlagging(true)}>Flag</Button>
      </>}
    >
      {team.flagged && <p className="mb-4 rounded-xl bg-coral/20 px-3 py-2 text-sm"><strong>Flagged:</strong> {team.flagged}</p>}
      <h3 className="mono-label text-ink/55">Members ({team.members.length}{team.segment?.admin.teamMax ? ` / ${team.segment.admin.teamMax}` : ", limit not announced"})</h3>
      <ul className="mt-2 divide-y divide-ink/5 rounded-2xl border border-ink/10">
        {team.members.map((m) => (
          <li key={m.participantId} className="flex items-center gap-3 px-4 py-2.5">
            <Avatar name={m.name} size={32} />
            <span className="flex-1"><span className="block text-sm font-semibold">{m.name}</span><span className="font-mono text-xs text-ink/50">{m.ref}</span></span>
            {m.role === "leader" && <StatusPill tone="dark" label="Leader" />}
          </li>
        ))}
      </ul>
      {team.invitations.length > 0 && <p className="mt-3 text-sm text-ink/60">Pending invitations: {team.invitations.map((i) => i.name).join(", ")}</p>}
      <p className="mt-3 text-sm">Submission: {team.submission ? <><strong>{team.submission.title}</strong> <StatusPill status={team.submission.status} /></> : <span className="text-ink/55">none yet</span>}</p>
      <h3 className="mono-label mt-5 text-ink/55">History</h3>
      <ol className="mt-2 space-y-2 border-l-2 border-ink/10 pl-4 text-sm">
        {[...team.history].reverse().map((e, i) => (
          <li key={i}><span className="font-semibold">{e.from ? `${e.from} → ` : ""}{e.to}</span> <span className="text-ink/55">· {e.by} · {fmtDateTime(e.at)}</span>{e.reason && <p className="text-ink/65">“{e.reason}”</p>}</li>
        ))}
      </ol>
      <ConfirmDialog open={flagging} onClose={() => setFlagging(false)} title={`Flag ${team.name}?`} description="Flags are visible to staff only." requireReason reasonLabel="What's the issue?" confirmLabel="Flag team" tone="danger"
        onConfirm={(reason) => run("flag", () => api.flagTeam(team.id, reason), "Team flagged")} />
    </Modal>
  );
}
