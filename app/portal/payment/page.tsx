"use client";

import { useState, type FormEvent } from "react";
import { Check, Wallet } from "lucide-react";
import { api } from "@/services";
import { useAction, useServiceQuery } from "@/hooks/use-service";
import { Async, Button, Card, EmptyState, Notice, PageHeader, StatusPill } from "@/components/ui/app-kit";
import { Checkout, TXN_PATTERN } from "@/components/payment/Checkout";
import { cn } from "@/lib/accent";
import { fmtBDT } from "@/lib/platform-utils";
import { DEMO_MODE } from "@/lib/demo-mode";

export default function PaymentPage() {
  const q = useServiceQuery(() => Promise.all([api.getMyPayments(), api.getPaymentOptions()]), []);
  return (
    <>
      <PageHeader eyebrow="Registration" title="Payment" description="Choose a method, send the fee, then enter the transaction ID. Organizers verify each payment before your ticket is issued." />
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

  const submit = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const form = ev.currentTarget;
    const e = { method: method ? undefined : "Choose how you paid", txn: TXN_PATTERN.test(txn) ? undefined : "Enter the transaction ID exactly as your receipt shows it" };
    setErrors(e);
    if (e.method || e.txn) return form.querySelector<HTMLInputElement>(e.method ? "input[type=radio]" : "input[name=transactionId]")?.focus();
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
        {(p.status === "verified" || (reported && p.status === "pending")) && (
          <ol aria-label="Payment progress" className="mt-4 grid grid-cols-3 gap-2">
            {["Payment sent", "Organizers verify", "Confirmed"].map((s, i) => {
              const at = p.status === "verified" ? 3 : 1;
              return (
                <li key={s} aria-current={i === at ? "step" : undefined} className={cn("border-t-4 pt-2 text-xs font-semibold sm:text-sm", i < at ? "border-blue" : i === at ? "border-yellow" : "border-ink/15 text-ink/60")}>
                  {i < at && <Check className="mr-1 inline size-4" aria-label="Done:" />}{s}
                </li>
              );
            })}
          </ol>
        )}
        {reported && <p className="mt-3 text-sm text-ink/70">Reported: <strong>{p.method}</strong>, transaction <span className="font-mono">{p.transactionRef}</span>{p.status === "pending" ? ". Waiting for organizers to verify it." : "."}</p>}
        {p.status === "rejected" && <Notice tone="danger" className="mt-3" title="Payment not accepted">{p.rejectionReason || "Organizers couldn't match this transaction."} Check the details and send them again.</Notice>}
        {(p.status === "verified" || p.status === "waived") && <Notice tone="success" className="mt-3">{p.status === "verified" ? "Payment verified." : "No payment needed for you."} Nothing more to do here.</Notice>}
      </Card>

      {open && (accounts.length === 0 ? (
        <Notice tone="info">Payment numbers haven&apos;t been published yet. We&apos;ll notify you when they are.</Notice>
      ) : (
        editing ? (
          <form noValidate onSubmit={submit}>
            <Checkout
              accounts={accounts}
              amount={p.expected}
              summary={`${p.purpose ?? "Amount due"} · ${p.ref}`}
              reference={p.ref}
              method={method}
              txn={txn}
              onMethod={(x) => { setMethod(x); setErrors({}); }}
              onTxn={(x) => { setTxn(x); setErrors({}); }}
              errors={errors}
              footer={
                <div className="flex flex-wrap gap-2 border-t border-ink/10 pt-5">
                  <Button type="submit" loading={pending === "pay"}>I&apos;ve paid {fmtBDT(p.expected)}, verify it</Button>
                  {reported && p.status === "pending" && <Button variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>}
                </div>
              }
            />
          </form>
        ) : (
          <Button variant="secondary" onClick={() => setEditing(true)}>Correct the details</Button>
        )
      ))}
    </div>
  );
}
