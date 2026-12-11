"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ArrowLeft, Ban, CheckCircle2, CreditCard, KeyRound, Mail, MessageSquarePlus, RefreshCcw, ShieldAlert, ShieldCheck, UserX, UserCheck, XCircle, AlertTriangle } from "lucide-react";
import type { Permission } from "@/types/platform";
import { api, ServiceError } from "@/services";
import { useAction, useServiceQuery, useSession } from "@/hooks/use-service";
import { Async, Avatar, Button, Card, CardHeader, Chip, ConfirmButton, DemoBanner, EmptyState, Field, LoadingBlock, Modal, PageHeader, StatusPill, Tabs, inputCls, type ButtonProps } from "@/components/ui/app-kit";
import { Ticket } from "@/components/tickets/Ticket";
import { RequirePerm, Timeline } from "@/features/admin-ops/ui";
import { fmtBDT, fmtDateTime } from "@/lib/platform-utils";
import { checkpoints } from "@/config/demo";
import { DEMO_MODE } from "@/lib/demo-mode";

type TabId = "overview" | "competition" | "checkins" | "notes" | "activity";

/** Confirm-with-reason action button, disabled with a hint when the role lacks permission. */
function Act({ perm, label, title, desc, fn, done, tone, disabled, ...btn }: { perm: Permission; label: string; title: string; desc: string; fn: (reason: string) => Promise<unknown>; done: string; tone?: "danger" } & Omit<ButtonProps, "onClick" | "title">) {
  const { can, user } = useSession();
  const { run } = useAction();
  const ok = can(perm) || user?.role === "super_admin";
  return (
    <ConfirmButton
      size="sm"
      variant={tone === "danger" ? "danger" : "secondary"}
      disabled={!ok || disabled}
      title={ok ? undefined : `Requires ${perm} permission`}
      confirm={{ title, description: desc, confirmLabel: label, tone: tone ?? "default", requireReason: true }}
      onConfirm={async (reason) => (await run(label, () => fn(reason).then(() => true), done)) ?? false}
      {...btn}
    >
      {label}
    </ConfirmButton>
  );
}

export function RegistrationDetail() {
  const { id } = useParams<{ id: string }>();
  const { can, user } = useSession();
  const { run } = useAction();
  const q = useServiceQuery(() => api.getParticipantDetail(id), [id]);
  const segs = useServiceQuery(() => api.getSegments({ includeUnpublished: true }), []);
  const [tab, setTab] = useState<TabId>("overview");
  const [note, setNote] = useState("");
  const [assign, setAssign] = useState("");
  const [showTicket, setShowTicket] = useState(false);
  const allowed = (p: Permission) => can(p) || user?.role === "super_admin";

  if (q.error instanceof ServiceError && q.error.code === "not_found") {
    return <EmptyState title="Participant not found" action={<Button href="/admin/registrations">Back to registrations</Button>}>No registration matches “{id}”.</EmptyState>;
  }

  return (
    <RequirePerm perm="participants.view">
      <Link href="/admin/registrations" className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-ink/60 hover:text-ink"><ArrowLeft className="size-4" /> Registrations</Link>
      <Async q={q} skeleton={<LoadingBlock rows={6} />}>
        {(d) => {
          const p = d.participant;
          const regActions: [string, "approved" | "correction_requested" | "rejected" | "cancelled", ReactNode, boolean][] = [
            ["Approve", "approved", <CheckCircle2 key="a" className="size-4" />, false],
            ["Request correction", "correction_requested", <AlertTriangle key="c" className="size-4" />, false],
            ["Reject", "rejected", <XCircle key="r" className="size-4" />, true],
            ["Cancel registration", "cancelled", <Ban key="x" className="size-4" />, true],
          ];
          const enrolled = new Set(d.segments.filter((s) => s.status !== "withdrawn").map((s) => s.segmentSlug));
          return (
            <>
              <PageHeader
                eyebrow={<span className="font-mono">{p.ref}</span>}
                title={<span className="flex items-center gap-3"><Avatar name={p.fullName} size={48} />{p.fullName}</span>}
                description={`${p.category} · ${p.department} · ${p.batch}`}
                actions={<><StatusPill status={d.registration.status} /><StatusPill status={d.payment.status} label={`Payment: ${d.payment.status}`} /><StatusPill status={d.ticket.status} /></>}
              />
              <DemoBanner className="mb-4">Fictional participant record. Actions are simulated and audit-logged in this browser only.</DemoBanner>

              <Card className="mb-5">
                <CardHeader title="Actions" description="Every action asks for a reason and is written to the audit log." />
                <div className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-24 text-xs font-bold tracking-wide text-ink/50 uppercase">Registration</span>
                    {regActions.map(([label, status, icon, danger]) => (
                      <Act key={status} perm="participants.edit" label={label} icon={icon} tone={danger ? "danger" : undefined} disabled={d.registration.status === status || !allowed("participants.edit")}
                        title={`${label}: ${p.fullName}?`} desc="The participant is notified. Ticket status is recalculated." fn={(r) => api.setRegistrationStatus(d.registration.id, status, r)} done={`Registration: ${label.toLowerCase()}`} />
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-24 text-xs font-bold tracking-wide text-ink/50 uppercase">Payment</span>
                    <Act perm="payments.manage" label="Verify payment" icon={<CreditCard className="size-4" />} disabled={d.payment.status === "verified" || !allowed("payments.manage")} title="Verify this demo payment?" desc="Marks the sample amount as received. No real money moves." fn={(r) => api.setPaymentStatus(d.payment.id, "verified", r)} done="Payment verified" />
                    <Act perm="payments.manage" label="Reject payment" tone="danger" icon={<XCircle className="size-4" />} disabled={d.payment.status === "rejected" || !allowed("payments.manage")} title="Reject this payment?" desc="The participant's ticket will stay inactive." fn={(r) => api.setPaymentStatus(d.payment.id, "rejected", r)} done="Payment rejected" />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-24 text-xs font-bold tracking-wide text-ink/50 uppercase">Ticket</span>
                    {d.ticket.status === "suspended" ? (
                      <Act perm="participants.edit" label="Reactivate ticket" icon={<ShieldCheck className="size-4" />} title="Reactivate this ticket?" desc="Status is recalculated from registration and payment." fn={(r) => api.setTicketStatus(d.ticket.id, "valid", r)} done="Ticket reactivated" />
                    ) : (
                      <Act perm="participants.edit" label="Suspend ticket" tone="danger" icon={<ShieldAlert className="size-4" />} disabled={d.ticket.status === "cancelled" || !allowed("participants.edit")} title="Suspend this ticket?" desc="Scanners will block entry until reactivated." fn={(r) => api.setTicketStatus(d.ticket.id, "suspended", r)} done="Ticket suspended" />
                    )}
                    <Act perm="participants.edit" label="Reissue ticket" icon={<RefreshCcw className="size-4" />} title="Reissue this ticket?" desc={`A new QR credential replaces ${d.ticket.credential}. The old QR code will stop working at every checkpoint.`} fn={(r) => api.reissueTicket(d.ticket.id, r)} done="Ticket reissued. Old QR invalidated." />
                    <Button size="sm" variant="ghost" onClick={() => setShowTicket(true)}>View ticket</Button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-24 text-xs font-bold tracking-wide text-ink/50 uppercase">Account</span>
                    {p.accountStatus === "suspended" ? (
                      <Act perm="participants.edit" label="Reactivate account" icon={<UserCheck className="size-4" />} title="Reactivate this account?" desc="The participant can log in again." fn={(r) => api.setAccountStatus(p.id, "active", r)} done="Account reactivated" />
                    ) : (
                      <Act perm="participants.edit" label="Suspend account" tone="danger" icon={<UserX className="size-4" />} title="Suspend this account?" desc="The participant can't log in to the portal while suspended." fn={(r) => api.setAccountStatus(p.id, "suspended", r)} done="Account suspended" />
                    )}
                    <div className="flex items-center gap-2">
                      <select aria-label="Segment to assign" className={inputCls.replace("w-full", "w-auto") + " py-1.5"} value={assign} onChange={(e) => setAssign(e.target.value)} disabled={!allowed("participants.edit")}>
                        <option value="">Assign segment…</option>
                        {segs.data?.filter((s) => !enrolled.has(s.slug)).map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
                      </select>
                      <Act perm="participants.edit" label="Assign" disabled={!assign || !allowed("participants.edit")} title={`Assign ${p.fullName} to ${segs.data?.find((s) => s.slug === assign)?.name ?? "segment"}?`} desc="Assigned directly as approved." fn={() => api.assignSegment(p.id, assign).then(() => setAssign(""))} done="Segment assigned" />
                    </div>
                  </div>
                </div>
              </Card>

              <Tabs<TabId>
                label="Participant record sections"
                value={tab}
                onChange={setTab}
                className="mb-5"
                tabs={[
                  { id: "overview", label: "Overview" },
                  { id: "competition", label: "Segments & teams", count: d.segments.length },
                  { id: "checkins", label: "Check-ins", count: d.checkIns.length },
                  { id: "notes", label: "Internal notes", count: p.notes.length },
                  { id: "activity", label: "Activity log", count: d.activity.length },
                ]}
              />

              {tab === "overview" && (
                <div className="grid gap-5 lg:grid-cols-3">
                  <Card className="lg:col-span-1">
                    <CardHeader title="Profile" />
                    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 p-5 text-sm">
                      {([
                        ["Student ID", <span key="s" className="font-mono">{p.studentId}</span>],
                        ["Email", <span key="e" className="flex items-center gap-1">{p.email} {p.emailVerified ? <Chip>verified</Chip> : <Chip className="bg-yellow/60">unverified</Chip>}</span>],
                        ["Phone", p.phone],
                        ["University", p.university],
                        ["Department", p.department],
                        ["Batch", p.batch],
                        ["T-shirt", p.tshirt || "—"],
                        ["Dietary", p.dietary || "—"],
                        ["Accessibility", p.accessibility || "—"],
                        ["Account", <StatusPill key="a" status={p.accountStatus} />],
                        ["Role", d.user.role],
                        ["Created", fmtDateTime(p.createdAt)],
                      ] as [string, ReactNode][]).map(([k, v]) => (
                        <div key={k} className="contents"><dt className="text-ink/55">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>
                      ))}
                    </dl>
                  </Card>
                  <Card>
                    <CardHeader title="Registration" description={d.registration.ref} />
                    <div className="p-5"><Timeline events={d.registration.history} /></div>
                  </Card>
                  <Card>
                    <CardHeader title="Payment" description={DEMO_MODE ? `${d.payment.ref} · demo sample amount` : "Payment collection is not switched on yet"} />
                    <div className="space-y-4 p-5">
                      <dl className="grid grid-cols-2 gap-2 text-sm">
                        <dt className="text-ink/55">Expected</dt><dd className="tabular-nums">{fmtBDT(d.payment.expected)}</dd>
                        <dt className="text-ink/55">Received</dt><dd className="tabular-nums">{fmtBDT(d.payment.received)}</dd>
                        <dt className="text-ink/55">Method</dt><dd>{d.payment.method}</dd>
                        <dt className="text-ink/55">Transaction</dt><dd className="font-mono text-xs">{d.payment.transactionRef}</dd>
                      </dl>
                      <Timeline events={d.payment.history} />
                    </div>
                  </Card>
                  <Card className="lg:col-span-3">
                    <CardHeader title="Ticket" description={`${d.ticket.passNo} · v${d.ticket.version} · credential ${d.ticket.credential}`} />
                    <div className="grid gap-4 p-5 sm:grid-cols-2">
                      <Timeline events={d.ticket.history} />
                      {d.ticket.revokedCredentials.length > 0 && (
                        <div className="text-sm"><p className="font-semibold">Revoked credentials</p><ul className="mt-1 space-y-1 font-mono text-xs text-ink/60">{d.ticket.revokedCredentials.map((c) => <li key={c} className="line-through">{c}</li>)}</ul></div>
                      )}
                    </div>
                  </Card>
                  <Card className="lg:col-span-3">
                    <CardHeader title="Certificates" />
                    <div className="p-5">
                      {d.certificates.length ? (
                        <ul className="flex flex-wrap gap-2">{d.certificates.map((c) => <li key={c.id} className="flex items-center gap-2 rounded-xl border border-ink/10 px-3 py-2 text-sm">{c.title}<StatusPill status={c.status} /></li>)}</ul>
                      ) : <p className="text-sm text-ink/55">No certificate records.</p>}
                    </div>
                  </Card>
                </div>
              )}

              {tab === "competition" && (
                <div className="grid gap-5 lg:grid-cols-2">
                  <Card>
                    <CardHeader title="Segments" />
                    <ul className="divide-y divide-ink/5">
                      {d.segments.map((s) => (
                        <li key={s.id} className="flex items-center justify-between gap-2 px-5 py-3 text-sm">
                          <span>{segs.data?.find((x) => x.slug === s.segmentSlug)?.name ?? s.segmentSlug}{s.rulesAcknowledged && <Chip className="ml-2">rules ack.</Chip>}</span>
                          <StatusPill status={s.status} />
                        </li>
                      ))}
                      {!d.segments.length && <li className="px-5 py-6 text-sm text-ink/55">Not registered for any segment.</li>}
                    </ul>
                  </Card>
                  <Card>
                    <CardHeader title="Teams" />
                    <ul className="divide-y divide-ink/5">
                      {d.teams.map((t) => (
                        <li key={t.id} className="px-5 py-3 text-sm">
                          <div className="flex items-center justify-between gap-2"><span className="font-semibold">{t.name} <span className="font-mono text-xs text-ink/50">{t.ref}</span></span><StatusPill status={t.status} /></div>
                          <p className="text-xs text-ink/55">{t.segment.name} · {t.members.map((m) => m.name + (m.role === "leader" ? " (leader)" : "")).join(", ")}</p>
                        </li>
                      ))}
                      {!d.teams.length && <li className="px-5 py-6 text-sm text-ink/55">No teams.</li>}
                    </ul>
                  </Card>
                  <Card className="lg:col-span-2">
                    <CardHeader title="Submissions" />
                    <ul className="divide-y divide-ink/5">
                      {d.submissions.map((s) => (
                        <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                          <span><span className="font-semibold">{s.title || "Untitled"}</span> <span className="font-mono text-xs text-ink/50">{s.ref}</span> <span className="text-ink/55">· {s.segmentSlug}</span></span>
                          <span className="flex items-center gap-2"><StatusPill status={s.status} /><Link className="text-xs font-semibold text-blue hover:underline" href={`/admin/submissions/${s.id}`}>Open</Link></span>
                        </li>
                      ))}
                      {!d.submissions.length && <li className="px-5 py-6 text-sm text-ink/55">No submissions.</li>}
                    </ul>
                  </Card>
                </div>
              )}

              {tab === "checkins" && (
                <Card>
                  <CardHeader title="Check-ins" description="Checkpoint scans recorded for this participant" />
                  <ul className="divide-y divide-ink/5">
                    {checkpoints.map((cp) => {
                      const c = d.checkIns.find((x) => x.checkpoint === cp.id);
                      return (
                        <li key={cp.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                          <span className="font-semibold">{cp.label}</span>
                          {c ? <span className="text-ink/65">{fmtDateTime(c.at)} · {c.by} · {c.location}</span> : <span className="text-ink/40">Not yet</span>}
                        </li>
                      );
                    })}
                  </ul>
                </Card>
              )}

              {tab === "notes" && (
                <Card>
                  <CardHeader title="Internal notes" description="Visible to staff only. Never shown to the participant." />
                  <div className="space-y-4 p-5">
                    <Field label="Add a note" htmlFor="note">
                      <textarea id="note" className={inputCls + " min-h-20"} value={note} onChange={(e) => setNote(e.target.value)} disabled={!allowed("participants.edit")} placeholder="E.g. Called about student ID mismatch." />
                    </Field>
                    <Button size="sm" icon={<MessageSquarePlus className="size-4" />} disabled={note.trim().length < 2 || !allowed("participants.edit")} onClick={async () => { if (await run("note", () => api.addParticipantNote(p.id, note.trim()).then(() => true), "Note added")) setNote(""); }}>Add note</Button>
                    <ul className="space-y-2">
                      {p.notes.map((n) => <li key={n.id} className="rounded-xl border border-ink/10 bg-paper px-4 py-3 text-sm"><p>{n.text}</p><p className="mt-1 text-xs text-ink/50">{n.by} · {fmtDateTime(n.at)}</p></li>)}
                      {!p.notes.length && <li className="text-sm text-ink/55">No notes yet.</li>}
                    </ul>
                  </div>
                </Card>
              )}

              {tab === "activity" && (
                <Card>
                  <CardHeader title="Activity log" description="Audited staff actions on this record" />
                  <ul className="divide-y divide-ink/5">
                    {d.activity.map((l) => (
                      <li key={l.id} className="px-5 py-3 text-sm">
                        <p><strong>{l.actorName}</strong> <span className="font-mono text-xs">{l.action}</span>{l.prev && <> · {l.prev} → {l.next}</>}</p>
                        <p className="text-xs text-ink/55">{fmtDateTime(l.at)}{l.reason && ` · “${l.reason}”`}</p>
                      </li>
                    ))}
                    {!d.activity.length && <li className="px-5 py-6 text-sm text-ink/55">No staff actions recorded.</li>}
                  </ul>
                </Card>
              )}

              <Modal open={showTicket} onClose={() => setShowTicket(false)} title="Ticket preview" description={DEMO_MODE ? "Exactly what the participant sees. Demo watermark applies." : "What the participant sees. The QR code itself is only shown to them."} size="md">
                <Ticket ticket={d.ticket} participant={p} segments={d.segments.filter((s) => s.status !== "withdrawn").map((s) => segs.data?.find((x) => x.slug === s.segmentSlug)?.short ?? s.segmentSlug)} />
              </Modal>
              <p className="mt-6 flex items-center gap-1.5 text-xs text-ink/45"><KeyRound className="size-3.5" /> Buttons are hidden or disabled by role in the UI only. The backend must enforce permissions. {DEMO_MODE && <><Mail className="ml-2 size-3.5" /> No emails are sent in the demo.</>}</p>
            </>
          );
        }}
      </Async>
    </RequirePerm>
  );
}
