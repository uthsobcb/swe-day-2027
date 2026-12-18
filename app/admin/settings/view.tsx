"use client";

import type { ReactNode } from "react";
import { Award, CreditCard, Database, Mail, Cloud, RotateCcw, ShieldCheck } from "lucide-react";
import { api } from "@/services";
import { EventSettingsCard } from "@/features/admin-ops/EventSettings";
import { DEMO_MODE } from "@/lib/demo-mode";
import { event } from "@/config/event";
import { PLANNED_CAPACITY } from "@/config/demo";
import { useDemoStore, resetDemo } from "@/stores/demo-store";
import { useServiceQuery, useSession } from "@/hooks/use-service";
import { Async, Card, CardHeader, Chip, ConfirmButton, DemoBanner, PageHeader, PermissionDenied, StatusPill } from "@/components/ui/app-kit";
import { toast } from "@/components/ui/toast";
import { fmtEventDate } from "@/lib/accent";
import { fmtBDT } from "@/lib/platform-utils";

const pending = <span className="text-ink/45 italic">Not confirmed</span>;

function Row({ label, children, note }: { label: string; children: ReactNode; note?: string }) {
  return (
    <div className="grid gap-1 border-b border-ink/5 px-5 py-3 last:border-0 sm:grid-cols-[200px_1fr]">
      <dt className="text-sm text-ink/55">{label}</dt>
      <dd className="text-sm">{children}{note && <span className="block text-xs text-ink/45">{note}</span>}</dd>
    </div>
  );
}

function Integration({ icon: I, name, note, on, onLabel = "Connected" }: { icon: typeof Mail; name: string; note: string; on: boolean; onLabel?: string }) {
  return (
    <li className="flex items-start gap-3 px-5 py-3.5">
      <I className="mt-0.5 size-5 shrink-0 text-ink/50" aria-hidden />
      <div className="flex-1"><p className="text-sm font-semibold">{name}</p><p className="text-xs text-ink/55">{note}</p></div>
      <StatusPill tone={on ? "success" : "neutral"} label={on ? onLabel : "Off"} />
    </li>
  );
}

export function SettingsView() {
  const { user } = useSession();
  const settings = useDemoStore((s) => s.settings);
  const integrations = useServiceQuery(() => api.getIntegrations(), []);
  const set = (patch: Partial<typeof settings>) => useDemoStore.setState((s) => ({ settings: { ...s.settings, ...patch } }));

  if (user && user.role !== "admin" && user.role !== "super_admin") return <PermissionDenied>Settings are limited to administrators.</PermissionDenied>;

  return (
    <>
      <PageHeader eyebrow="System" title="Settings" description={DEMO_MODE ? "Event configuration, demo controls, privacy and integrations." : "Event configuration, integrations and privacy."} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Event" description={DEMO_MODE ? "Read-only. Managed in config/event.ts and only changed once the organizing committee confirms." : "Fixed facts from config/event.ts. Registration rules, dates and contact are edited below."} />
          <dl>
            <Row label="Name">{event.name}</Row>
            <Row label="Organizer">{event.organizer.department}, {event.organizer.university}</Row>
            {DEMO_MODE && <Row label="Date">{event.date ? fmtEventDate(event.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : pending}</Row>}
            <Row label="Timezone">{event.timezone}</Row>
            <Row label="Venue">{event.venue ? event.venue.name : pending}</Row>
            <Row label="Planned attendance" note="Planning reference only, not a registration count or cap.">{event.plannedAttendance.students.toLocaleString()} students + {event.plannedAttendance.faculty} faculty = {PLANNED_CAPACITY.toLocaleString()}</Row>
            <Row label="Registration fee" note={`Per segment: ${event.registration.fees ? fmtBDT(event.registration.fees.perSegment) : "—"} per person (Project Showcase only once selected; Career & Networking, Cultural Performance and Live Band free).`}>{event.registration.fees ? `${fmtBDT(event.registration.fees.base.student)} students, alumni & guests · ${fmtBDT(event.registration.fees.base.faculty)} faculty` : pending}</Row>
            {DEMO_MODE && <Row label="Registration deadline">{event.registration.deadline ?? pending}</Row>}
            {DEMO_MODE && <Row label="Contact email">{event.contact.email ?? pending}</Row>}
          </dl>
        </Card>

        {!DEMO_MODE && <EventSettingsCard />}

        <Card>
          <CardHeader title="Integrations" description={DEMO_MODE ? "No production services are connected in the demo." : "What this deployment has configured. Credentials live on the server only."} />
          {DEMO_MODE ? (
            <ul className="divide-y divide-ink/5">
              {([
                [CreditCard, "Payment gateway", "Not connected. Payments are verified manually in the demo."],
                [Mail, "Email delivery", "Not connected. No emails, verification codes or invites are sent."],
                [Cloud, "File storage", "Not connected. Uploaded files stay in the participant's browser."],
                [Database, "Database & API", "Not connected. Demo data lives in this browser (localStorage)."],
                [ShieldCheck, "Authentication server", "Not connected. The role switcher is a demo, not real sign-in."],
              ] as const).map(([I, name, note]) => <Integration key={name} icon={I} name={name} note={note} on={false} />)}
            </ul>
          ) : (
            <Async q={integrations}>
              {(i) => (
                <ul className="divide-y divide-ink/5">
                  <Integration icon={Database} name="Database & API" on={i.database} note={i.database ? "MongoDB replica set reachable." : "Database unreachable. Check the server."} />
                  <Integration icon={Mail} name="Email delivery" on={i.email} note={i.email ? "Resend. Verification, reset and notification emails are sent." : "Not configured. Emails fail instead of pretending to send."} />
                  <Integration icon={ShieldCheck} name="Sign-in" on onLabel={i.googleSignIn ? "Password + Google" : "Password"} note={i.googleSignIn ? "Email and password, or Google for existing accounts." : "Email and password. Google sign-in isn't configured."} />
                  <Integration icon={CreditCard} name="Payments" on onLabel={i.onlinePayments ? "Online" : "Manual"} note={i.onlinePayments ? "An online provider is configured." : "Participants pay to your listed numbers; finance staff verify each transaction ID."} />
                  <Integration icon={Cloud} name="File storage" on={i.fileUploads} note={i.fileUploads ? "Uploads enabled." : "Off. Submissions use links instead of uploads."} />
                  <Integration icon={Award} name="Certificates" on={i.certificates} note={i.certificates ? "Organizers can generate and issue certificates." : "Off until organizers are ready to issue them."} />
                </ul>
              )}
            </Async>
          )}
        </Card>

        {DEMO_MODE && <Card>
          <CardHeader title="Demo controls" description="Simulate network conditions for testing loading, error and offline states." />
          <div className="space-y-3 p-5">
            <DemoBanner />
            <label className="flex items-center justify-between gap-3 rounded-xl border border-ink/10 px-4 py-3 text-sm">
              <span><strong>Network unavailable</strong><span className="block text-xs text-ink/55">Every request fails until switched off.</span></span>
              <input type="checkbox" className="size-5 accent-blue" checked={settings.offline} onChange={(e) => set({ offline: e.target.checked })} />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-xl border border-ink/10 px-4 py-3 text-sm">
              <span><strong>Fail the next save</strong><span className="block text-xs text-ink/55">The next change is rejected once.</span></span>
              <input type="checkbox" className="size-5 accent-blue" checked={settings.failNext} onChange={(e) => set({ failNext: e.target.checked })} />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-xl border border-ink/10 px-4 py-3 text-sm">
              <span><strong>Simulated latency</strong><span className="block text-xs text-ink/55">{settings.latencyMs} ms per request</span></span>
              <input type="range" min={0} max={2000} step={50} value={settings.latencyMs} onChange={(e) => set({ latencyMs: Number(e.target.value) })} aria-label="Simulated latency in milliseconds" className="w-40 accent-blue" />
            </label>
            <ConfirmButton
              variant="danger"
              size="sm"
              icon={<RotateCcw className="size-4" />}
              confirm={{ title: "Reset all demo data?", description: "Registrations, teams, submissions, check-ins and logs return to the fictional seed. Only this browser is affected.", confirmLabel: "Reset demo data", tone: "danger", typeToConfirm: "RESET" }}
              onConfirm={() => { resetDemo(); toast("Demo data reset", "success"); }}
            >
              Reset demo data
            </ConfirmButton>
          </div>
        </Card>}

        <Card>
          <CardHeader title="Privacy & data retention" description="Principles for the production build" />
          <ul className="list-disc space-y-2 py-4 pr-5 pl-9 text-sm text-ink/75">
            <li>QR codes carry an opaque credential only. Never names, phone numbers, emails or student IDs.</li>
            <li>Collect only what the event needs.</li>
            <li>Personal records and payment evidence are deleted or anonymised after the event. The retention period is <Chip>to be confirmed</Chip> by the department.</li>
            <li>Exports contain personal data. Download only when needed and store them securely.</li>
            <li>Every status change is audit-logged with the actor and a reason.</li>
            <li>Results are never shown publicly until an administrator publishes them.</li>
          </ul>
        </Card>
      </div>
    </>
  );
}
