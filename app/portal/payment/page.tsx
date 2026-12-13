"use client";

import { useState } from "react";
import { Wallet } from "lucide-react";
import { api } from "@/services";
import { useAction, useServiceQuery } from "@/hooks/use-service";
import { Async, Button, Card, EmptyState, Notice, PageHeader, StatusPill, inputCls } from "@/components/ui/app-kit";
import { AccountList, EvidenceFields, TXN_PATTERN } from "@/components/payment/PayFields";
import { fmtBDT } from "@/lib/platform-utils";
import { DEMO_MODE } from "@/lib/demo-mode";

export default function PaymentPage() {
  const q = useServiceQuery(() => Promise.all([api.getMyPayments(), api.getPaymentOptions()]), []);
  return (
    <>
      <PageHeader eyebrow="Registration" title="Payment" description="Send the fee to one of the listed numbers, then enter the transaction ID. Organizers verify each payment before your ticket is issued." />
      {DEMO_MODE && <Notice tone="warning" className="mb-5">Demo: no money moves and nothing is verified for real. Use made-up transaction IDs.</Notice>}
      <Async q={q} empty={([list]) => !list.length && <EmptyState icon={<Wallet className="size-5" />} title="Nothing to pay">Your registration has no fee due.</EmptyState>}>
        {([list, opts]) => (
          <div className="space-y-8">
            {/* Unpaid first, so what's owed is at the top. */}
            {[...list].sort((a, b) => Number(!["pending", "rejected"].includes(a.status)) - Number(!["pending", "rejected"].includes(b.status))).map((p) => (
              <PaymentCard key={`${p.id}:${p.status}:${p.transactionRef}`} payment={p} accounts={opts.accounts} onChanged={q.reload} />
            ))}
          </div>
        )}
      </Async>
    </>
  );
}

function PaymentCard({ payment: p, accounts, onChanged }: { onChanged: () => void; payment: Awaited<ReturnType<typeof api.getMyPayments>>[number]; accounts: Awaited<ReturnType<typeof api.getPaymentOptions>>["accounts"] }) {
  const reported = !!p.transactionRef && p.transactionRef !== "—";
  const open = p.status === "pending" || p.status === "rejected";
  const [editing, setEditing] = useState(!reported || p.status === "rejected");
  const [method, setMethod] = useState("");
  const [txn, setTxn] = useState("");
  const [errors, setErrors] = useState<{ method?: string; txn?: string }>({});
  const { run, pending } = useAction();

  const submit = async () => {
    const e = { method: method ? undefined : "Choose how you paid", txn: TXN_PATTERN.test(txn) ? undefined : "Enter the transaction ID exactly as your receipt shows it" };
    setErrors(e);
    if (e.method || e.txn) return;
    if (await run("pay", () => api.submitPaymentEvidence(p.id, { method, transactionId: txn }), "Payment details sent for verification")) {
      setEditing(false);
      onChanged();
    }
  };

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="mono-label text-ink/60">{p.purpose ?? "Amount due"} · {p.ref}</p>
            <p className="font-display text-3xl font-bold">{fmtBDT(p.expected)}</p>
          </div>
          <StatusPill status={p.status} />
        </div>
        {reported && <p className="mt-3 text-sm text-ink/70">Reported: <strong>{p.method}</strong>, transaction <span className="font-mono">{p.transactionRef}</span>{p.status === "pending" ? ". Waiting for organizers to verify it." : "."}</p>}
        {p.status === "rejected" && <Notice tone="danger" className="mt-3" title="Payment not accepted">{p.rejectionReason || "Organizers couldn't match this transaction."} Check the details and send them again.</Notice>}
        {(p.status === "verified" || p.status === "waived") && <Notice tone="success" className="mt-3">{p.status === "verified" ? "Payment verified." : "No payment needed for you."} Nothing more to do here.</Notice>}
      </Card>

      {open && (accounts.length === 0 ? (
        <Notice tone="info">Payment numbers haven&apos;t been published yet. We&apos;ll notify you when they are.</Notice>
      ) : (
        <Card className="space-y-5 p-5">
          <AccountList accounts={accounts} />
          {editing ? (
            <>
              <EvidenceFields accounts={accounts} method={method} txn={txn} onMethod={setMethod} onTxn={setTxn} errors={errors} inputClass={inputCls} />
              <div className="flex gap-2">
                <Button loading={pending === "pay"} onClick={submit}>Send for verification</Button>
                {reported && p.status === "pending" && <Button variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>}
              </div>
            </>
          ) : (
            <Button variant="secondary" onClick={() => setEditing(true)}>Correct the details</Button>
          )}
        </Card>
      ))}
    </div>
  );
}
