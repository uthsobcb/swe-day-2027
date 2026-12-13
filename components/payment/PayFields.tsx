"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import type { PaymentOptions } from "@/types/platform";
import { cn } from "@/lib/accent";

export const TXN_PATTERN = /^[A-Z0-9-]{6,40}$/;

/** The accounts to pay into, with copyable numbers. */
export function AccountList({ accounts }: { accounts: PaymentOptions["accounts"] }) {
  const [copied, setCopied] = useState<string | null>(null);
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {accounts.map((a) => (
        <li key={a.key} className="rounded-2xl border-2 border-ink bg-paper p-4">
          <p className="flex items-baseline justify-between gap-2">
            <span className="font-display text-lg font-bold">{a.provider}</span>
            <span className="mono-label text-ink/60 capitalize">{a.accountType}</span>
          </p>
          <p className="mt-1 flex items-center gap-2">
            <span className="font-mono text-lg font-bold tracking-wide">{a.accountNumber}</span>
            <button
              type="button"
              aria-label={`Copy ${a.provider} number`}
              className="rounded-full p-1.5 hover:bg-ink/10"
              onClick={() => navigator.clipboard?.writeText(a.accountNumber).then(() => { setCopied(a.key); setTimeout(() => setCopied(null), 1500); }, () => {})}
            >
              {copied === a.key ? <Check className="size-4" /> : <Copy className="size-4" />}
            </button>
          </p>
          {a.accountName && <p className="text-sm text-ink/70">{a.accountName}</p>}
          {a.instructions && <p className="mt-2 text-sm text-ink/70">{a.instructions}</p>}
        </li>
      ))}
    </ul>
  );
}

/** Method + transaction ID inputs. Values are controlled by the parent form. */
export function EvidenceFields({ accounts, method, txn, onMethod, onTxn, errors, inputClass }: {
  accounts: PaymentOptions["accounts"];
  method: string;
  txn: string;
  onMethod: (v: string) => void;
  onTxn: (v: string) => void;
  errors?: { method?: string; txn?: string };
  inputClass: string;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <label htmlFor="pay-method" className="mono-label mb-1.5 block">Paid with</label>
        <select id="pay-method" value={method} onChange={(e) => onMethod(e.target.value)} className={inputClass} aria-invalid={!!errors?.method}>
          <option value="">Choose…</option>
          {[...new Set(accounts.map((a) => a.provider))].map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        {errors?.method && <p role="alert" className="mt-1 text-xs font-semibold text-[#b3261e]">{errors.method}</p>}
      </div>
      <div>
        <label htmlFor="pay-txn" className="mono-label mb-1.5 block">Transaction ID</label>
        <input id="pay-txn" value={txn} onChange={(e) => onTxn(e.target.value.toUpperCase())} className={cn(inputClass, "font-mono uppercase")} autoComplete="off" spellCheck={false} maxLength={40} placeholder="e.g. 9FK3L2XQ7A" aria-invalid={!!errors?.txn} />
        {errors?.txn && <p role="alert" className="mt-1 text-xs font-semibold text-[#b3261e]">{errors.txn}</p>}
      </div>
    </div>
  );
}
