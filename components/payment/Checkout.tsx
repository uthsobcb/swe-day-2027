"use client";

import Image from "next/image";
import { useId, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Check, Copy, Download, Landmark, QrCode, Wallet } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import type { PaymentOptions } from "@/types/platform";
import { cn } from "@/lib/accent";

export const TXN_PATTERN = /^[A-Z0-9-]{6,40}$/;

type Account = PaymentOptions["accounts"][number];

/** "bKash (Redwan)" → "bKash": accounts of the same service share one tile. */
const brandOf = (a: Account) => a.provider.replace(/\s*\([^)]*\)$/, "");
const kindOf = (a: Account) => (a.qrPayload ? "Scan to pay" : a.accountType === "bank" ? "Bank transfer" : "Mobile banking");
const LOGOS = ["bkash", "rocket", "upay"];
const VERB: Record<Account["accountType"], string> = { personal: "Send Money", merchant: "Payment", agent: "Cash Out", bank: "a transfer" };
const focusRing = "has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-blue";

function Mark({ a }: { a: Account }) {
  const brand = brandOf(a);
  const Icon = a.qrPayload ? QrCode : a.accountType === "bank" ? Landmark : null;
  const logo = !Icon && LOGOS.find((l) => brand.toLowerCase().includes(l));
  return (
    <span aria-hidden className="relative grid h-10 w-12 shrink-0 place-items-center">
      {logo ? (
        <Image src={`/branding/payments/${logo}.png`} alt="" fill sizes="48px" className="object-contain" />
      ) : (
        <span className="font-display grid size-10 place-items-center rounded-xl text-lg font-bold text-white" style={{ background: /nagad/i.test(brand) ? "#C8102E" : "#14213D" }}>
          {Icon ? <Icon className="size-5" /> : brand[0].toUpperCase()}
        </span>
      )}
    </span>
  );
}

function CopyRow({ label, value, copy = value }: { label: string; value: string; copy?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <dt className="text-xs text-ink/60">{label}</dt>
        <dd className="font-mono text-lg font-bold tracking-wide break-all">{value}</dd>
      </div>
      <button
        type="button"
        aria-label={`Copy ${label.toLowerCase()}`}
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-ink/20 bg-white px-3 text-sm font-semibold hover:border-ink/50"
        onClick={() => navigator.clipboard?.writeText(copy).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => {})}
      >
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}<span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
      </button>
    </div>
  );
}

/** Phones can't scan their own screen, so the code can be saved and opened from the payment app's gallery. */
function Qr({ a }: { a: Account }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const save = () => {
    const link = document.createElement("a");
    link.href = ref.current!.toDataURL("image/png");
    link.download = "swe-day-2027-bangla-qr.png";
    link.click();
  };
  return (
    <div className="flex flex-col items-center gap-3 py-4">
      <QRCodeCanvas ref={ref} value={a.qrPayload!} size={768} marginSize={4} role="img" aria-label={`${a.provider} code for ${a.accountNumber}`} className="rounded-xl border border-ink/10" style={{ width: "min(100%, 17rem)", height: "auto" }} />
      <button type="button" onClick={save} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-ink/20 bg-white px-4 text-sm font-semibold hover:border-ink/50"><Download className="size-4" /> Save QR image</button>
    </div>
  );
}

/**
 * Checkout panel: choose a method, see the one account to pay, then report the transaction ID.
 * No gateway is involved: the payer sends the money in their own app and staff verify it.
 * `method` is the chosen account's provider; values are controlled by the parent form.
 */
export function Checkout({ accounts, amount, summary, reference, method, txn, onMethod, onTxn, errors, footer }: {
  accounts: Account[];
  /** Whole taka. */
  amount: number;
  summary: ReactNode;
  /** What to type as the transfer's reference, when one exists already. */
  reference?: string;
  method: string;
  txn: string;
  onMethod: (v: string) => void;
  onTxn: (v: string) => void;
  errors?: { method?: string; txn?: string };
  footer?: ReactNode;
}) {
  const id = useId();
  const [key, setKey] = useState(() => accounts.find((a) => a.provider === method)?.key);
  const account = accounts.find((a) => a.key === key);
  const brands = [...new Map([...accounts].reverse().map((a) => [brandOf(a), a])).values()].reverse();
  const siblings = account ? accounts.filter((a) => brandOf(a) === brandOf(account)) : [];
  const choose = (a: Account) => { setKey(a.key); onMethod(a.provider); };
  const total = `৳${amount.toLocaleString("en-US")}`;
  const error = (which: "method" | "txn") => errors?.[which] && <p id={`${id}-${which}-err`} role="alert" className="mt-2 flex items-center gap-1 text-sm font-semibold text-[#B42318]"><AlertTriangle className="size-4" />{errors[which]}</p>;

  return (
    <section aria-labelledby={`${id}-h`} className="overflow-hidden rounded-2xl border border-ink/15 bg-white text-ink">
      <header className="on-dark flex flex-wrap items-center justify-between gap-4 bg-navy px-5 py-5 text-paper sm:px-6">
        <div className="min-w-0">
          <h3 id={`${id}-h`} className="font-display text-lg font-bold">SWE-DAY 2027 payment</h3>
          <div className="mt-0.5 text-sm text-paper/75">{summary}</div>
        </div>
        <p className="font-display text-3xl font-bold"><span className="sr-only">Amount to pay: </span>{total}</p>
      </header>

      <div className="space-y-6 p-5 sm:p-6">
        <fieldset aria-describedby={errors?.method ? `${id}-method-err` : undefined}>
          <legend className="mb-3 font-bold">Choose a payment method</legend>
          <div className="grid gap-2.5 min-[420px]:grid-cols-2 md:grid-cols-3">
            {brands.map((a) => {
              const on = !!account && brandOf(account) === brandOf(a);
              return (
                <label key={a.key} className={cn("relative flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors", focusRing, on ? "border-blue bg-ice/60 ring-1 ring-blue" : "border-ink/20 hover:border-ink/50")}>
                  <input type="radio" name={`${id}-brand`} className="sr-only" checked={on} onChange={() => choose(a)} />
                  <Mark a={a} />
                  <span className="min-w-0 leading-tight"><span className="block font-bold">{brandOf(a)}</span><span className="text-xs text-ink/60">{kindOf(a)}</span></span>
                  {on && <Check aria-hidden className="absolute top-1.5 right-1.5 size-4 text-blue" />}
                </label>
              );
            })}
          </div>
          {error("method")}
        </fieldset>

        {!account ? (
          <p className="flex items-center gap-3 rounded-xl bg-ice/50 p-4 text-sm text-ink/70"><Wallet aria-hidden className="size-5 shrink-0" /> Pick a method to see where to send {total}.</p>
        ) : (
          <>
            {siblings.length > 1 && (
              <fieldset>
                <legend className="mb-2 text-sm font-semibold">Pay any one of these {brandOf(account)} accounts</legend>
                <div className="flex flex-wrap gap-2">
                  {siblings.map((a) => (
                    <label key={a.key} className={cn("relative flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold", focusRing, a.key === key ? "border-navy bg-navy text-paper" : "border-ink/20 hover:border-ink/50")}>
                      <input type="radio" name={`${id}-account`} className="sr-only" checked={a.key === key} onChange={() => choose(a)} />
                      {a.accountName || a.accountNumber}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            <div className="rounded-xl bg-ice/50 px-4 py-1.5">
              {account.qrPayload && <Qr a={account} />}
              <dl className="divide-y divide-ink/10">
                <CopyRow key={account.key} label={account.accountType === "bank" ? "Account number" : `${account.qrPayload ? "QR" : brandOf(account)} number`} value={account.accountNumber} />
                <CopyRow label="Amount" value={total} copy={String(amount)} />
                {account.accountName && <div className="py-2.5"><dt className="text-xs text-ink/60">Account holder</dt><dd className="font-semibold">{account.accountName}</dd></div>}
              </dl>
              {account.instructions && <p className="border-t border-ink/10 py-2.5 text-sm text-ink/75">{account.instructions}</p>}
            </div>

            <ol className="space-y-2 text-sm">
              {[
                account.qrPayload ? <>Scan the code with bKash or any bank app that supports Bangla QR, or save it and open it from the app&apos;s gallery.</> : <>Open your {account.accountType === "bank" ? "bank" : brandOf(account)} app and make <strong>{VERB[account.accountType]}</strong> to the number above.</>,
                <>Pay exactly <strong>{total}</strong>. For the reference, use {reference ? <strong className="font-mono">{reference}</strong> : <strong>your student ID or phone number</strong>}.</>,
                <>Copy the transaction ID from your receipt and enter it below.</>,
              ].map((s, i) => (
                <li key={i} className="flex gap-3"><span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-navy text-xs font-bold text-paper">{i + 1}</span><span className="pt-0.5">{s}</span></li>
              ))}
            </ol>

            <div>
              <label htmlFor={`${id}-txn`} className="mb-1.5 block font-bold">Transaction ID</label>
              <input
                id={`${id}-txn`} name="transactionId" value={txn} onChange={(e) => onTxn(e.target.value.toUpperCase().replace(/\s/g, ""))}
                className={cn("h-13 w-full rounded-xl border bg-white px-4 font-mono text-base uppercase", errors?.txn ? "border-[#B42318]" : "border-ink/50")}
                autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false} maxLength={40}
                aria-invalid={!!errors?.txn} aria-describedby={cn(`${id}-txn-hint`, errors?.txn && `${id}-txn-err`)}
              />
              {error("txn")}
              <p id={`${id}-txn-hint`} className="mt-1.5 text-sm text-ink/60">Shown as TrxID, TxnId or reference number on the receipt, for example 9FK3L2XQ7A.</p>
            </div>
          </>
        )}
        {footer}
      </div>
    </section>
  );
}
