"use client";

import { useEffect, useState } from "react";
import { KeyRound, Lock, Save } from "lucide-react";
import { api } from "@/services";
import { useAction, useServiceQuery, useSession } from "@/hooks/use-service";
import { useDemoStore } from "@/stores/demo-store";
import { DEMO_MODE } from "@/lib/demo-mode";
import { Async, Button, Card, CardHeader, ConfirmButton, DemoBanner, EmptyState, Field, LoadingBlock, PageHeader, StatusPill, inputCls } from "@/components/ui/app-kit";
import { toast } from "@/components/ui/toast";
import { PhotoPicker } from "./PhotoCropper";
import { StrengthMeter, checkPassword } from "./password";
import type { Participant } from "@/types/platform";

const phoneRe = /^(\+?88)?01[3-9]\d{8}$|^\+880 1000-\d{6}$/;
type Editable = Pick<Participant, "fullName" | "phone" | "department" | "batch" | "tshirt" | "dietary" | "accessibility">;
const pick = (p: Participant): Editable => ({ fullName: p.fullName, phone: p.phone, department: p.department, batch: p.batch, tshirt: p.tshirt, dietary: p.dietary, accessibility: p.accessibility });

export function ProfilePage() {
  const { participant } = useSession();
  const q = useServiceQuery(() => (participant ? api.getParticipant(participant.id) : Promise.reject(new Error("No participant profile"))), [participant?.id]);
  if (!participant) return <EmptyState title="No participant profile">This account isn&apos;t linked to a participant registration.</EmptyState>;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Profile & settings" title="Your profile" description="Keep your details up to date so organizers can reach you." />
      <Async q={q} skeleton={<LoadingBlock rows={4} />}>
        {(p) => (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="space-y-6">
              <PersonalForm key={p.id + p.fullName} p={p} />
              <PasswordCard />
            </div>
            <div className="space-y-6">
              <VerifiedCard p={p} />
              <NotificationPrefs />
              <DangerZone />
            </div>
          </div>
        )}
      </Async>
      <DemoBanner />
    </div>
  );
}

function PersonalForm({ p }: { p: Participant }) {
  const [v, setV] = useState<Editable>(pick(p));
  const [errors, setErrors] = useState<Partial<Record<keyof Editable, string>>>({});
  const { run, pending } = useAction();
  const google = useSession().user?.image;
  const photo = useDemoStore((s) => s.ephemeral.photos[p.id]) ?? google;
  const dirty = JSON.stringify(v) !== JSON.stringify(pick(p));
  const set = <K extends keyof Editable>(k: K, val: Editable[K]) => setV((x) => ({ ...x, [k]: val }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: typeof errors = {};
    if (v.fullName.trim().length < 2) errs.fullName = "Enter your full name.";
    if (!phoneRe.test(v.phone.trim())) errs.phone = "Enter a valid Bangladeshi mobile number (01XXXXXXXXX).";
    if (v.department.trim().length < 2) errs.department = "Enter your department.";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    await run("save", () => api.updateParticipant(p.id, { ...v, fullName: v.fullName.trim(), phone: v.phone.trim() }), "Profile saved");
  };

  return (
    <Card>
      <CardHeader title="Personal information" />
      <form onSubmit={save} noValidate className="space-y-5 p-5">
        <PhotoPicker name={v.fullName} value={photo} onChange={(d) => useDemoStore.setState((s) => {
          const photos = { ...s.ephemeral.photos };
          if (d) photos[p.id] = d;
          else delete photos[p.id];
          return { ephemeral: { ...s.ephemeral, photos } };
        })} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" htmlFor="pf-name" error={errors.fullName} required className="sm:col-span-2">
            <input id="pf-name" autoComplete="name" className={inputCls} value={v.fullName} onChange={(e) => set("fullName", e.target.value)} aria-invalid={!!errors.fullName || undefined} />
          </Field>
          <Field label="Phone" htmlFor="pf-phone" error={errors.phone} required>
            <input id="pf-phone" type="tel" autoComplete="tel" className={inputCls} value={v.phone} onChange={(e) => set("phone", e.target.value)} aria-invalid={!!errors.phone || undefined} />
          </Field>
          <Field label="Batch" htmlFor="pf-batch">
            <input id="pf-batch" className={inputCls} value={v.batch} onChange={(e) => set("batch", e.target.value)} />
          </Field>
          <Field label="Department" htmlFor="pf-dept" error={errors.department} required>
            <input id="pf-dept" className={inputCls} value={v.department} onChange={(e) => set("department", e.target.value)} aria-invalid={!!errors.department || undefined} />
          </Field>
          <Field label="T-shirt size" htmlFor="pf-tshirt">
            <select id="pf-tshirt" className={inputCls} value={v.tshirt} onChange={(e) => set("tshirt", e.target.value as Editable["tshirt"])}>
              <option value="">Prefer not to say</option>
              {["XS", "S", "M", "L", "XL", "XXL"].map((s) => <option key={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Dietary preferences" htmlFor="pf-diet" className="sm:col-span-2">
            <input id="pf-diet" className={inputCls} value={v.dietary} onChange={(e) => set("dietary", e.target.value)} placeholder="e.g. vegetarian, allergies" />
          </Field>
          <Field label="Accessibility requirements" htmlFor="pf-a11y" className="sm:col-span-2">
            <textarea id="pf-a11y" className={inputCls + " min-h-20"} value={v.accessibility} onChange={(e) => set("accessibility", e.target.value)} />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" icon={<Save className="size-4" />} loading={pending === "save"} disabled={!dirty}>Save changes</Button>
          {dirty && <Button variant="ghost" onClick={() => { setV(pick(p)); setErrors({}); }}>Discard</Button>}
          {!dirty && <span className="text-xs text-ink/50">No unsaved changes</span>}
        </div>
      </form>
    </Card>
  );
}

function VerifiedCard({ p }: { p: Participant }) {
  const rows: [string, string][] = [["Registration reference", p.ref], ["Student / staff ID", p.studentId], ["Email", p.email], ["University", p.university], ["Category", p.category]];
  return (
    <Card>
      <CardHeader title={<span className="flex items-center gap-2"><Lock className="size-4" /> Verified details</span>} description="Locked after verification. Contact the organizers to change these." />
      <dl className="divide-y divide-ink/5 px-5 py-2 text-sm">
        {rows.map(([k, val]) => (
          <div key={k} className="flex flex-wrap justify-between gap-2 py-2.5"><dt className="text-ink/55">{k}</dt><dd className="font-semibold break-all">{val}</dd></div>
        ))}
        <div className="flex justify-between gap-2 py-2.5"><dt className="text-ink/55">Email status</dt><dd><StatusPill status={p.emailVerified ? "verified" : "pending_verification"} label={p.emailVerified ? "Verified" : "Unverified"} /></dd></div>
      </dl>
      {!p.emailVerified && <div className="px-5 pb-5"><Button size="sm" href="/verify-email">Verify email</Button></div>}
    </Card>
  );
}

function PasswordCard() {
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState<{ password?: string; confirm?: string }>({});
  const { run, pending } = useAction();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const issue = checkPassword(next, confirm);
    setErr(issue ? { [issue.field]: issue.message } : {});
    if (issue) return;
    const ok = await run("pw", () => api.changePassword(cur, next), DEMO_MODE ? "Password changed (demo: nothing stored)" : "Password changed. Other devices were signed out.");
    if (ok !== undefined) { setCur(""); setNext(""); setConfirm(""); }
  };
  return (
    <Card>
      <CardHeader title={<span className="flex items-center gap-2"><KeyRound className="size-4" /> Change password</span>} description="Demo: passwords are validated and discarded, never stored." />
      <form onSubmit={submit} noValidate className="grid gap-4 p-5 sm:grid-cols-2">
        <Field label="Current password" htmlFor="pw-cur" className="sm:col-span-2">
          <input id="pw-cur" type="password" autoComplete="current-password" className={inputCls} value={cur} onChange={(e) => setCur(e.target.value)} />
        </Field>
        <Field label="New password" htmlFor="pw-new" error={err.password}>
          <input id="pw-new" type="password" autoComplete="new-password" className={inputCls} value={next} onChange={(e) => setNext(e.target.value)} aria-invalid={!!err.password || undefined} />
          <StrengthMeter password={next} />
        </Field>
        <Field label="Confirm new password" htmlFor="pw-conf" error={err.confirm}>
          <input id="pw-conf" type="password" autoComplete="new-password" className={inputCls} value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={!!err.confirm || undefined} />
        </Field>
        <div className="sm:col-span-2"><Button type="submit" variant="secondary" loading={pending === "pw"}>Update password</Button></div>
      </form>
    </Card>
  );
}

const PREF_KEY = "swe-day-2027-notification-prefs";
const prefDefs = [
  ["announcements", "Organizer announcements"],
  ["segments", "Segment updates & rules"],
  ["teams", "Team invitations"],
  ["submissions", "Submission status"],
  ["results", "Results & certificates"],
] as const;
type Prefs = Record<(typeof prefDefs)[number][0], boolean>;
const defaultPrefs: Prefs = { announcements: true, segments: true, teams: true, submissions: true, results: true };

function NotificationPrefs() {
  const [prefs, setPrefs] = useState<Prefs>(defaultPrefs);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(PREF_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of a local, non-sensitive preference
      if (raw) setPrefs({ ...defaultPrefs, ...JSON.parse(raw) });
    } catch {}
  }, []);
  const toggle = (k: keyof Prefs) =>
    setPrefs((p) => {
      const n = { ...p, [k]: !p[k] };
      localStorage.setItem(PREF_KEY, JSON.stringify(n));
      return n;
    });
  return (
    <Card>
      <CardHeader title="Email notifications" description="Saved on this device only (demo). Urgent event notices are always shown in the portal." />
      <ul className="divide-y divide-ink/5 px-5 py-2">
        {prefDefs.map(([k, label]) => (
          <li key={k}>
            <label className="flex cursor-pointer items-center justify-between gap-3 py-2.5 text-sm">
              {label}
              <input type="checkbox" role="switch" aria-checked={prefs[k]} checked={prefs[k]} onChange={() => toggle(k)} className="size-5 accent-blue" />
            </label>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function DangerZone() {
  return (
    <Card className="border-coral">
      <CardHeader title="Danger zone" description="Requests are reviewed by organizers." />
      <div className="p-5">
        <ConfirmButton
          variant="danger"
          size="sm"
          confirm={{
            title: "Request account deletion?",
            description: "Organizers will review your request. Your registration, team memberships and submissions would be removed, and your ticket cancelled. This demo only simulates the request; nothing is deleted.",
            confirmLabel: "Send request",
            tone: "danger",
            requireReason: true,
            reasonLabel: "Why are you leaving?",
          }}
          onConfirm={async () => {
            await new Promise((r) => setTimeout(r, 500));
            toast("Deletion request sent (simulated). Organizers will contact you.", "success");
          }}
        >
          Request account deletion
        </ConfirmButton>
      </div>
    </Card>
  );
}
