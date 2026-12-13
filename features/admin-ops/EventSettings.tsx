"use client";

import { useState } from "react";
import type { EventSettingsView } from "@/types/platform";
import { api } from "@/services";
import { useAction, useServiceQuery, useSession } from "@/hooks/use-service";
import { Async, Button, Card, CardHeader, Field, inputCls } from "@/components/ui/app-kit";

// ponytail: Asia/Dhaka has no DST, so a fixed +06:00 converts datetime-local <-> ISO. Use Intl if the event timezone ever changes.
const OFFSET = "+06:00";
const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 6 * 3600_000).toISOString().slice(0, 16) : "");
const toIso = (local: string) => (local ? new Date(local + OFFSET).toISOString() : null);

type Form = Omit<EventSettingsView, "reservedCount">;

/** Registration rules and published facts from the database. Super administrators edit; others read. */
export function EventSettingsCard() {
  const q = useServiceQuery(() => api.getEventSettings(), []);
  return (
    <Card>
      <CardHeader title="Registration & event" description="Stored in the database and enforced by the server. Times are Asia/Dhaka." />
      <Async q={q}>{(d) => <EventForm key={JSON.stringify(d)} initial={d} onSaved={q.reload} />}</Async>
    </Card>
  );
}

function EventForm({ initial, onSaved }: { initial: EventSettingsView; onSaved: () => void }) {
  const { user } = useSession();
  const canEdit = user?.role === "super_admin";
  const { reservedCount, ...start } = initial;
  const [f, setF] = useState<Form>(start);
  const { run, pending } = useAction();
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const changed = (Object.keys(f) as (keyof Form)[]).filter((k) => f[k] !== start[k]);
  const toggle = (k: "registrationEnabled" | "emailVerificationRequired" | "manualApprovalRequired", label: string, hint: string) => (
    <label className="flex items-start justify-between gap-3 rounded-xl border border-ink/10 px-4 py-3 text-sm">
      <span><strong>{label}</strong><span className="block text-xs text-ink/55">{hint}</span></span>
      <input type="checkbox" className="mt-0.5 size-5 accent-blue" disabled={!canEdit} checked={f[k]} onChange={(e) => set(k, e.target.checked)} />
    </label>
  );

  return (
    <fieldset disabled={!canEdit} className="space-y-4 p-5">
      {toggle("registrationEnabled", "Registration open", "Master switch. Off: nobody can register, whatever the dates say.")}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Opens at" htmlFor="es-open" hint="Optional">
          <input id="es-open" type="datetime-local" className={inputCls} value={toLocal(f.registrationOpensAt)} onChange={(e) => set("registrationOpensAt", toIso(e.target.value))} />
        </Field>
        <Field label="Deadline" htmlFor="es-close" hint="Optional. Registration closes at this time.">
          <input id="es-close" type="datetime-local" className={inputCls} value={toLocal(f.registrationClosesAt)} onChange={(e) => set("registrationClosesAt", toIso(e.target.value))} />
        </Field>
        <Field label="Participant limit" htmlFor="es-max" hint={`Optional. ${reservedCount} seat${reservedCount === 1 ? "" : "s"} taken.`}>
          <input id="es-max" type="number" min={1} className={inputCls} value={f.maximumParticipants ?? ""} onChange={(e) => set("maximumParticipants", e.target.value ? Number(e.target.value) : null)} />
        </Field>
        <Field label="Event date" htmlFor="es-date">
          <input id="es-date" type="datetime-local" className={inputCls} value={toLocal(f.eventDate)} onChange={(e) => set("eventDate", toIso(e.target.value))} />
        </Field>
        <Field label="Contact email" htmlFor="es-email">
          <input id="es-email" type="email" className={inputCls} value={f.contactEmail ?? ""} onChange={(e) => set("contactEmail", e.target.value.trim() || null)} />
        </Field>
        <Field label="Contact phone" htmlFor="es-phone">
          <input id="es-phone" type="tel" className={inputCls} value={f.contactPhone ?? ""} onChange={(e) => set("contactPhone", e.target.value.trim() || null)} />
        </Field>
      </div>
      {toggle("emailVerificationRequired", "Require email verification", "Participants confirm their email before approval.")}
      {toggle("manualApprovalRequired", "Manual approval", "Organizers approve each registration. Off: eligible registrations confirm automatically.")}
      {canEdit ? (
        <div className="flex justify-end gap-2">
          <Button variant="ghost" disabled={!changed.length} onClick={() => setF(start)}>Discard</Button>
          <Button loading={pending === "save"} disabled={!changed.length} onClick={async () => { if (await run("save", () => api.updateEventSettings(Object.fromEntries(changed.map((k) => [k, f[k]]))), "Event settings saved")) onSaved(); }}>Save changes</Button>
        </div>
      ) : <p className="text-xs text-ink/55">Only super administrators can change these.</p>}
    </fieldset>
  );
}
