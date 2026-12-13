"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Eye, Gift, RotateCcw, XCircle, ImageOff } from "lucide-react";
import type { Payment, PaymentStatus } from "@/types/platform";
import { api } from "@/services";
import { useAction, useServiceQuery, useSession } from "@/hooks/use-service";
import { Async, Button, ConfirmButton, LoadingBlock, Modal, Notice, PageHeader, Stat, StatusPill, labelFor } from "@/components/ui/app-kit";
import { DataTable, col } from "@/components/tables/DataTable";
import { RequirePerm, Timeline } from "@/features/admin-ops/ui";
import { PaymentAccountsButton } from "@/features/admin-ops/PaymentAccounts";
import { fmtBDT } from "@/lib/platform-utils";
import { SAMPLE_FEE_BDT } from "@/config/demo";
import { DEMO_MODE } from "@/lib/demo-mode";

type Row = Payment & { name: string; registrationRef: string };

const h = col<Row>();
const baseColumns = h.columns([
  h.accessor("ref", { header: "Payment ref", cell: (c) => <span className="whitespace-nowrap"><span className="font-mono text-xs">{c.getValue()}</span>{c.row.original.purpose && <span className="block text-xs text-ink/55">{c.row.original.purpose}</span>}</span> }),
  h.accessor("name", { header: "Participant", cell: (c) => <Link onClick={(e) => e.stopPropagation()} href={`/admin/registrations/${c.row.original.participantId}`} className="font-semibold hover:underline">{c.getValue()}</Link> }),
  h.accessor("registrationRef", { header: "Registration", cell: (c) => <span className="font-mono text-xs whitespace-nowrap">{c.getValue()}</span> }),
  h.accessor("method", { header: "Method", filterFn: "equalsString" }),
  h.accessor("expected", { header: DEMO_MODE ? "Expected (sample)" : "Expected", cell: (c) => <span className="tabular-nums">{fmtBDT(c.getValue())}</span> }),
  h.accessor("received", { header: DEMO_MODE ? "Received (sample)" : "Received", cell: (c) => <span className="tabular-nums">{fmtBDT(c.getValue())}</span> }),
  h.accessor("transactionRef", { header: "Transaction", cell: (c) => <span className="font-mono text-xs whitespace-nowrap">{c.getValue()}</span> }),
  h.accessor((r) => (r.evidence ? "Yes" : "No"), { id: "evidence", header: "Evidence", filterFn: "equalsString" }),
  h.accessor("status", { header: "Status", filterFn: "equalsString", cell: (c) => <StatusPill status={c.getValue()} /> }),
]);

const actions: { status: PaymentStatus; label: string; icon: React.ReactNode; variant: "success" | "danger" | "secondary"; desc: string }[] = [
  { status: "verified", label: "Verify", icon: <CheckCircle2 className="size-3.5" />, variant: "success", desc: DEMO_MODE ? "Marks the sample amount as received and activates the ticket if registration is approved." : "Confirms the transfer was received. The registration is confirmed when nothing else is outstanding." },
  { status: "rejected", label: "Reject", icon: <XCircle className="size-3.5" />, variant: "danger", desc: "The ticket stays inactive. The participant is asked to pay again." },
  { status: "refunded", label: "Refund", icon: <RotateCcw className="size-3.5" />, variant: "secondary", desc: DEMO_MODE ? "Records a refund. No money moves in the demo." : "Records that the money was returned. Only after the registration is cancelled. This doesn't move money." },
  { status: "waived", label: "Waive", icon: <Gift className="size-3.5" />, variant: "secondary", desc: "No payment required for this participant (e.g. faculty or guests)." },
];

function PayAction({ rows, a, clear }: { rows: Row[]; a: (typeof actions)[number]; clear?: () => void }) {
  const { can, user } = useSession();
  const { run } = useAction();
  const ok = can("payments.manage") || user?.role === "super_admin";
  const applicable = rows.filter((r) => r.status !== a.status);
  return (
    <ConfirmButton
      size="xs"
      variant={a.variant}
      icon={a.icon}
      disabled={!ok || applicable.length === 0}
      title={ok ? undefined : "Requires payments.manage permission"}
      confirm={{ title: `${a.label} ${applicable.length} payment${applicable.length === 1 ? "" : "s"}?`, description: a.desc, confirmLabel: a.label, tone: a.variant === "danger" ? "danger" : "default", requireReason: true }}
      onConfirm={async (reason) => {
        const done = await run(a.label, async () => {
          for (const r of applicable) await api.setPaymentStatus(r.id, a.status, reason);
          return true;
        }, `${applicable.length} payment(s): ${labelFor(a.status)}`);
        if (done) clear?.();
        return done ?? false;
      }}
    >
      {a.label}
    </ConfirmButton>
  );
}

export function PaymentsView() {
  const q = useServiceQuery(() => api.listPayments(), []);
  const [open, setOpen] = useState<Row | null>(null);
  const columns = useMemo(() => [
    ...baseColumns,
    h.display({ id: "actions", header: "", cell: (c) => <Button size="xs" variant="ghost" icon={<Eye className="size-3.5" />} onClick={(e) => { e.stopPropagation(); setOpen(c.row.original); }}>Review</Button> }),
  ], []);
  const current = open && q.data?.find((p) => p.id === open.id);

  return (
    <RequirePerm perm="payments.manage">
      <PageHeader eyebrow="Finance" title="Payments" description="Verify, reject, refund or waive registration payments." actions={<PaymentAccountsButton />} />
      {DEMO_MODE && <Notice tone="warning" className="mb-4" title="Demo amounts only">
        Registration fees are not announced. Every amount here is a sample value ({fmtBDT(SAMPLE_FEE_BDT)}) for fictional records. No payment gateway is connected.
      </Notice>}
      <Async q={q} skeleton={<LoadingBlock rows={8} />}>
        {(rows) => {
          const count = (s: PaymentStatus) => rows.filter((r) => r.status === s).length;
          return (
            <>
              <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                <Stat label="Pending verification" value={count("pending")} accent={count("pending") ? "bg-yellow/40" : "bg-white"} />
                <Stat label="Verified" value={count("verified")} />
                <Stat label="Waived" value={count("waived")} />
                <Stat label="Sample total received" value={fmtBDT(rows.reduce((s, r) => s + (r.status === "verified" ? r.received : 0), 0))} hint="Fictional sample amounts" />
              </div>
              <DataTable
                data={rows}
                columns={columns}
                getRowId={(r) => r.id}
                label="Payments"
                searchPlaceholder="Name, payment ref, transaction…"
                filters={[
                  { columnId: "status", label: "Status", options: ["pending", "verified", "rejected", "refunded", "failed", "waived"].map((v) => ({ value: v, label: labelFor(v) })) },
                  { columnId: "method", label: "Method", options: [...new Set(rows.map((r) => r.method))].map((v) => ({ value: v, label: v })) },
                  { columnId: "evidence", label: "Evidence", options: [{ value: "Yes", label: "Uploaded" }, { value: "No", label: "None" }] },
                ]}
                exportName="payments"
                exportRow={(r) => ({ ref: r.ref, participant: r.name, registration: r.registrationRef, method: r.method, expected_sample: r.expected, received_sample: r.received, transaction: r.transactionRef, evidence: r.evidence ?? "", status: r.status })}
                onRowClick={setOpen}
                bulkActions={(sel, clear) => actions.map((a) => <PayAction key={a.status} rows={sel} a={a} clear={clear} />)}
              />
            </>
          );
        }}
      </Async>

      <Modal open={!!current} onClose={() => setOpen(null)} title={current ? `Payment ${current.ref}` : ""} description={current ? `${current.name} · ${current.registrationRef}` : ""} size="lg">
        {current && (
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-4">
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <dt className="text-ink/55">Status</dt><dd><StatusPill status={current.status} /></dd>
                <dt className="text-ink/55">Expected</dt><dd>{fmtBDT(current.expected)} <span className="text-xs text-ink/45">sample</span></dd>
                <dt className="text-ink/55">Received</dt><dd>{fmtBDT(current.received)}</dd>
                <dt className="text-ink/55">Method</dt><dd>{current.method}</dd>
                <dt className="text-ink/55">Transaction</dt><dd className="font-mono text-xs">{current.transactionRef}</dd>
              </dl>
              <div className="flex flex-wrap gap-2">{actions.map((a) => <PayAction key={a.status} rows={[current]} a={a} />)}</div>
              <Timeline events={current.history} />
            </div>
            <div>
              <p className="mb-2 text-sm font-semibold">Payment evidence</p>
              <div className="grid aspect-[3/4] place-items-center rounded-2xl border-2 border-dashed border-ink/20 bg-paper p-4 text-center text-sm text-ink/55">
                {current.evidence ? (
                  <span><ImageOff className="mx-auto mb-2 size-8" aria-hidden /><span className="font-mono text-xs">{current.evidence}</span><br />Placeholder. Evidence files aren&apos;t stored in the demo.</span>
                ) : (
                  <span><ImageOff className="mx-auto mb-2 size-8" aria-hidden />No evidence uploaded.</span>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </RequirePerm>
  );
}
