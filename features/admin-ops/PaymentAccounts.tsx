"use client";

import { useState } from "react";
import { Plus, Smartphone, Trash2 } from "lucide-react";
import type { PaymentAccount } from "@/types/platform";
import { api } from "@/services";
import { useAction, useServiceQuery } from "@/hooks/use-service";
import { Button, Field, Modal, Notice, inputCls } from "@/components/ui/app-kit";
import { DEMO_MODE } from "@/lib/demo-mode";

const TYPES: PaymentAccount["accountType"][] = ["personal", "merchant", "agent", "bank"];
const blank = (): PaymentAccount => ({ key: `acc-${Date.now().toString(36)}`, provider: "", accountType: "personal", accountNumber: "", accountName: "", instructions: "", active: true });

/** Finance staff manage the numbers participants pay into. Only active ones appear during registration. */
export function PaymentAccountsButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" icon={<Smartphone className="size-4" />} onClick={() => setOpen(true)}>Payment numbers</Button>
      {open && <Editor onClose={() => setOpen(false)} />}
    </>
  );
}

function Editor({ onClose }: { onClose: () => void }) {
  const q = useServiceQuery(() => api.listPaymentAccounts(), []);
  const [rows, setRows] = useState<PaymentAccount[] | null>(null);
  const [required, setRequired] = useState<boolean | null>(null);
  const list = rows ?? q.data?.accounts ?? [];
  const collect = required ?? q.data?.paymentRequired ?? false;
  const { run, pending } = useAction();
  const edit = (i: number, patch: Partial<PaymentAccount>) => setRows(list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const invalid = (collect && !list.some((r) => r.active)) || list.some((r) => r.provider.trim().length < 2 || !/^[0-9A-Za-z +-]{5,40}$/.test(r.accountNumber.trim()));

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="Payment numbers"
      description="Where participants send their registration fee. Active numbers are shown during registration and in the portal; staff then verify each transaction ID."
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button loading={pending === "save"} disabled={invalid || (!rows && required === null)} onClick={async () => { if (await run("save", () => api.savePaymentAccounts({ paymentRequired: collect, accounts: list.map((r) => ({ ...r, provider: r.provider.trim(), accountNumber: r.accountNumber.trim() })) }), "Payment settings saved")) onClose(); }}>Save</Button>
      </>}
    >
      {DEMO_MODE && <Notice tone="warning" className="mb-4">Demo: use fictional numbers only. Nothing here receives money.</Notice>}
      {q.loading && !rows ? <p className="text-sm text-ink/60">Loading…</p> : (
        <div className="space-y-4">
          {!DEMO_MODE && (
            <label className="flex items-start gap-3 rounded-xl border border-ink/15 bg-ice/40 p-4 text-sm">
              <input type="checkbox" checked={collect} onChange={(e) => setRequired(e.target.checked)} className="mt-0.5 size-4 accent-blue" />
              <span><strong>Collect fees at registration</strong><br />New registrations owe the configured fee and see these numbers. Needs at least one active number.</span>
            </label>
          )}
          {list.length === 0 && <p className="text-sm text-ink/60">No numbers yet. Participants see “Payment details will be announced” until you add one.</p>}
          {list.map((r, i) => (
            <fieldset key={r.key} className="grid gap-3 rounded-xl border border-ink/15 p-4 sm:grid-cols-2">
              <Field label="Method" htmlFor={`pa-p-${i}`} required hint="e.g. bKash, Nagad, Rocket, Bank transfer">
                <input id={`pa-p-${i}`} className={inputCls} value={r.provider} maxLength={30} onChange={(e) => edit(i, { provider: e.target.value })} />
              </Field>
              <Field label="Account type" htmlFor={`pa-t-${i}`}>
                <select id={`pa-t-${i}`} className={inputCls} value={r.accountType} onChange={(e) => edit(i, { accountType: e.target.value as PaymentAccount["accountType"] })}>
                  {TYPES.map((t) => <option key={t} value={t} className="capitalize">{t}</option>)}
                </select>
              </Field>
              <Field label="Number" htmlFor={`pa-n-${i}`} required>
                <input id={`pa-n-${i}`} className={inputCls} value={r.accountNumber} inputMode="tel" maxLength={40} onChange={(e) => edit(i, { accountNumber: e.target.value })} />
              </Field>
              <Field label="Account name" htmlFor={`pa-a-${i}`} hint="Optional, as shown to the payer">
                <input id={`pa-a-${i}`} className={inputCls} value={r.accountName} maxLength={80} onChange={(e) => edit(i, { accountName: e.target.value })} />
              </Field>
              <Field label="Instructions" htmlFor={`pa-i-${i}`} className="sm:col-span-2" hint="Optional, e.g. “Send Money, use your registration reference as the note.”">
                <textarea id={`pa-i-${i}`} rows={2} className={inputCls} value={r.instructions} maxLength={500} onChange={(e) => edit(i, { instructions: e.target.value })} />
              </Field>
              <Field label="Bangla QR text" htmlFor={`pa-q-${i}`} className="sm:col-span-2" hint="Optional. Scan the QR with any QR reader and paste the text (starts with 000201). Payers see it as a QR code.">
                <textarea id={`pa-q-${i}`} rows={2} className={inputCls} value={r.qrPayload ?? ""} maxLength={600} spellCheck={false} onChange={(e) => edit(i, { qrPayload: e.target.value })} />
              </Field>
              <div className="flex items-center justify-between sm:col-span-2">
                <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={r.active} onChange={(e) => edit(i, { active: e.target.checked })} className="size-4 accent-blue" /> Show to participants</label>
                <Button size="xs" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => setRows(list.filter((_, j) => j !== i))}>Remove</Button>
              </div>
            </fieldset>
          ))}
          <Button size="sm" variant="secondary" icon={<Plus className="size-4" />} disabled={list.length >= 10} onClick={() => setRows([...list, blank()])}>Add a number</Button>
        </div>
      )}
    </Modal>
  );
}
