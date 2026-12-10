"use client";

import { useMemo, useState } from "react";
import { Ban, Eye, RefreshCcw, ShieldAlert, ShieldCheck } from "lucide-react";
import type { TicketStatus } from "@/types/platform";
import { api } from "@/services";
import { useAction, useServiceQuery, useSession } from "@/hooks/use-service";
import { Async, Button, ConfirmButton, DemoBanner, LoadingBlock, Modal, Notice, PageHeader, Stat, StatusPill, labelFor } from "@/components/ui/app-kit";
import { DataTable, col } from "@/components/tables/DataTable";
import { Ticket } from "@/components/tickets/Ticket";
import { RequirePerm, Timeline } from "@/features/admin-ops/ui";
import { fmtDate } from "@/lib/platform-utils";

type Row = Awaited<ReturnType<typeof api.listTickets>>[number];
const h = col<Row>();
const base = h.columns([
  h.accessor("passNo", { header: "Pass no.", cell: (c) => <span className="font-mono text-xs whitespace-nowrap">{c.getValue()}</span> }),
  h.accessor("name", { header: "Participant", cell: (c) => <span className="font-semibold">{c.getValue()}</span> }),
  h.accessor("category", { header: "Category", filterFn: "equalsString" }),
  h.accessor("credential", { header: "QR credential", cell: (c) => <span className="font-mono text-xs text-ink/60">{c.getValue()}</span> }),
  h.accessor("version", { header: "Version", cell: (c) => `v${c.getValue()}` }),
  h.accessor((r) => r.issuedAt ?? "", { id: "issuedAt", header: "Issued", cell: (c) => fmtDate(c.getValue() || null) }),
  h.accessor((r) => r.checkIns.length, { id: "scans", header: "Scans" }),
  h.accessor("status", { header: "Status", filterFn: "equalsString", cell: (c) => <StatusPill status={c.getValue()} /> }),
]);

function TicketActions({ t, onReissued }: { t: Row; onReissued: (oldC: string, newC: string) => void }) {
  const { can, user } = useSession();
  const { run } = useAction();
  const ok = can("participants.edit") || user?.role === "super_admin";
  const hint = ok ? undefined : "Requires participants.edit permission";
  const set = (status: TicketStatus, label: string) => async (reason: string) => (await run(label, () => api.setTicketStatus(t.id, status, reason).then(() => true), `Ticket ${label.toLowerCase()}`)) ?? false;
  return (
    <div className="flex flex-wrap gap-2">
      {t.status === "suspended" ? (
        <ConfirmButton size="sm" variant="success" icon={<ShieldCheck className="size-4" />} disabled={!ok} title={hint} confirm={{ title: `Reactivate ${t.passNo}?`, description: "Status is recalculated from registration and payment.", confirmLabel: "Reactivate", requireReason: true }} onConfirm={set("valid", "Reactivated")}>Reactivate</ConfirmButton>
      ) : (
        <ConfirmButton size="sm" variant="secondary" icon={<ShieldAlert className="size-4" />} disabled={!ok || t.status === "cancelled"} title={hint} confirm={{ title: `Suspend ${t.passNo}?`, description: "Scanners will refuse entry until it is reactivated.", confirmLabel: "Suspend", tone: "danger", requireReason: true }} onConfirm={set("suspended", "Suspended")}>Suspend</ConfirmButton>
      )}
      <ConfirmButton size="sm" variant="danger" icon={<Ban className="size-4" />} disabled={!ok || t.status === "cancelled"} title={hint} confirm={{ title: `Cancel ${t.passNo}?`, description: "The ticket is revoked permanently. The participant can't use it at any checkpoint.", confirmLabel: "Cancel ticket", tone: "danger", requireReason: true, typeToConfirm: t.passNo }} onConfirm={set("cancelled", "Cancelled")}>Cancel</ConfirmButton>
      <ConfirmButton
        size="sm"
        variant="secondary"
        icon={<RefreshCcw className="size-4" />}
        disabled={!ok || t.status === "cancelled"}
        title={hint}
        confirm={{ title: `Reissue ${t.passNo}?`, description: <>A new QR credential is generated. The current one (<code className="font-mono">{t.credential}</code>) stops working immediately and scans as revoked.</>, confirmLabel: "Reissue", requireReason: true }}
        onConfirm={async (reason) => {
          const nt = await run("Reissue", () => api.reissueTicket(t.id, reason), "Ticket reissued");
          if (nt) onReissued(t.credential, nt.credential);
          return !!nt;
        }}
      >
        Reissue
      </ConfirmButton>
    </div>
  );
}

export function TicketsView() {
  const q = useServiceQuery(() => api.listTickets(), []);
  const segs = useServiceQuery(() => api.getSegments({ includeUnpublished: true }), []);
  const [openId, setOpenId] = useState<string | null>(null);
  const [reissued, setReissued] = useState<{ oldC: string; newC: string } | null>(null);
  const current = q.data?.find((t) => t.id === openId) ?? null;
  const person = useServiceQuery(() => (current ? api.getParticipantDetail(current.participantId) : Promise.resolve(null)), [current?.participantId ?? null]);
  const columns = useMemo(() => [...base, h.display({ id: "view", header: "", cell: (c) => <Button size="xs" variant="ghost" icon={<Eye className="size-3.5" />} onClick={(e) => { e.stopPropagation(); setOpenId(c.row.original.id); }}>Open</Button> })], []);

  return (
    <RequirePerm perm="participants.edit">
      <PageHeader eyebrow="Participants" title="Tickets" description="Suspend, cancel or reissue e-tickets. Reissuing invalidates the previous QR code." />
      <DemoBanner className="mb-4">Demo tickets carry an opaque credential only and are watermarked NOT VALID FOR ENTRY.</DemoBanner>
      <Async q={q} skeleton={<LoadingBlock rows={8} />}>
        {(rows) => {
          const c = (s: TicketStatus) => rows.filter((r) => r.status === s).length;
          return (
            <>
              <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                <Stat label="Valid" value={c("valid")} />
                <Stat label="Checked in" value={c("checked_in")} />
                <Stat label="Pending" value={c("registration_pending") + c("payment_pending") + c("verification_pending")} />
                <Stat label="Suspended / cancelled" value={c("suspended") + c("cancelled")} accent={c("suspended") ? "bg-coral/20" : "bg-white"} />
              </div>
              <DataTable
                data={rows}
                columns={columns}
                getRowId={(r) => r.id}
                label="Tickets"
                searchPlaceholder="Pass no., name, credential…"
                filters={[
                  { columnId: "status", label: "Status", options: ["registration_pending", "payment_pending", "verification_pending", "valid", "checked_in", "suspended", "cancelled"].map((v) => ({ value: v, label: labelFor(v) })) },
                  { columnId: "category", label: "Category", options: ["Student", "Faculty", "Alumni", "Guest"].map((v) => ({ value: v, label: v })) },
                ]}
                initialHidden={["credential"]}
                exportName="tickets"
                exportRow={(r) => ({ passNo: r.passNo, participant: r.name, category: r.category, status: r.status, version: r.version, issued: r.issuedAt ?? "", scans: r.checkIns.length })}
                onRowClick={(r) => setOpenId(r.id)}
              />
            </>
          );
        }}
      </Async>

      <Modal open={!!current} onClose={() => { setOpenId(null); setReissued(null); }} title={current ? current.passNo : ""} description={current ? `${current.name} · v${current.version}` : ""} size="xl">
        {current && (
          <div className="grid gap-6 md:grid-cols-[420px_1fr]">
            <div>
              {person.data ? (
                <Ticket ticket={current} participant={person.data.participant} segments={person.data.segments.filter((s) => s.status !== "withdrawn").map((s) => segs.data?.find((x) => x.slug === s.segmentSlug)?.short ?? s.segmentSlug)} />
              ) : <LoadingBlock rows={3} />}
            </div>
            <div className="space-y-4">
              {reissued && (
                <Notice tone="success" title="Ticket reissued">
                  <span className="font-mono text-xs line-through">{reissued.oldC}</span> → <span className="font-mono text-xs font-bold">{reissued.newC}</span>
                  <br />The old QR code now scans as revoked.
                </Notice>
              )}
              <TicketActions t={current} onReissued={(oldC, newC) => setReissued({ oldC, newC })} />
              <div>
                <p className="mb-2 text-sm font-semibold">History</p>
                <Timeline events={current.history} />
              </div>
              {current.revokedCredentials.length > 0 && (
                <div className="text-sm"><p className="font-semibold">Revoked credentials</p><ul className="mt-1 font-mono text-xs text-ink/55">{current.revokedCredentials.map((x) => <li key={x} className="line-through">{x}</li>)}</ul></div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </RequirePerm>
  );
}
