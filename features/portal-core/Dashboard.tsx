"use client";

import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowRight, Bell, CalendarDays, CheckCircle2, Circle, FileText, LayoutGrid, Mail, Megaphone, Pin, Sparkles, Ticket as TicketIcon, Users, Wallet, type LucideIcon,
} from "lucide-react";
import { api } from "@/services";
import { useAction, useServiceQuery, useSession } from "@/hooks/use-service";
import { useDemoStore } from "@/stores/demo-store";
import { DEMO_MODE } from "@/lib/demo-mode";
import {
  Async, Avatar, Button, Card, CardHeader, DemoBanner, EmptyState, ErrorState, LoadingBlock, PageHeader, Skeleton, Stat, StatusPill, Chip,
} from "@/components/ui/app-kit";
import { onlyWatching } from "@/features/portal-competition/shared";
import { qrPayload, ticketStateUi } from "@/components/tickets/Ticket";
import { event } from "@/config/event";
import { cn, fmtEventDate } from "@/lib/accent";
import { fmtDate, timeAgo } from "@/lib/platform-utils";
import type { Participant, Ticket } from "@/types/platform";

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

export function PortalDashboard() {
  const { participant, user } = useSession();
  if (!participant || !user) return <EmptyState title="No participant profile">This account isn&apos;t linked to a participant registration.</EmptyState>;
  return <Dashboard participant={participant} userId={user.id} />;
}

function Dashboard({ participant: p, userId }: { participant: Participant; userId: string }) {
  const ticket = useServiceQuery(() => api.getParticipantTicket(p.id), [p.id]);
  const segs = useServiceQuery(() => api.getParticipantSegments(p.id), [p.id]);
  const teams = useServiceQuery(() => api.getTeamsForParticipant(p.id), [p.id]);
  const subs = useServiceQuery(() => api.getSubmissionsForParticipant(p.id), [p.id]);
  const notes = useServiceQuery(() => api.getNotifications(userId), [userId]);
  const ann = useServiceQuery(() => api.getAnnouncementsFor(userId), [userId]);
  const pays = useServiceQuery(() => api.getMyPayments(), [p.id]);
  const google = useSession().user?.image;
  const photo = useDemoStore((s) => s.ephemeral.photos[p.id]) ?? google;
  const { run, pending } = useAction();

  const t = ticket.data;
  const pendingTicket = t && ["registration_pending", "payment_pending", "verification_pending"].includes(t.status);
  const unread = notes.data?.filter((n) => !n.read).length ?? 0;

  /* Action centre: derive to-dos from live data */
  type Todo = { id: string; icon: LucideIcon; title: string; body: string; href?: string; cta?: string; tone: "urgent" | "normal" | "info" };
  const todos: Todo[] = [];
  if (!p.emailVerified) todos.push({ id: "verify", icon: Mail, title: "Verify your email", body: "Confirm your address so we can reach you about your ticket.", href: "/verify-email", cta: "Verify", tone: "urgent" });
  if (t?.status === "payment_pending") todos.push({ id: "pay", icon: Wallet, title: "Complete payment", body: "Send the fee to a listed number and enter the transaction ID. Your ticket activates once payment is verified.", href: "/portal/payment", cta: "Pay", tone: "normal" });
  for (const x of pays.data ?? []) {
    if (x.purpose && x.purpose !== "Registration fee" && ((x.status === "pending" && !x.transactionRef) || x.status === "rejected"))
      todos.push({ id: `pay-${x.id}`, icon: Wallet, title: `Pay for ${x.purpose}`, body: `৳${x.expected} confirms your place in this segment.`, href: "/portal/payment", cta: "Pay", tone: "normal" });
  }
  if (t?.status === "registration_pending" || t?.status === "verification_pending") todos.push({ id: "review", icon: CheckCircle2, title: "Registration under review", body: t.status === "verification_pending" ? "Organizers requested a correction or verification. Check your notifications." : "Nothing to do yet. We'll notify you when you're approved.", href: "/portal/notifications", cta: "Notifications", tone: "info" });
  for (const inv of teams.data?.invitations ?? []) todos.push({ id: inv.id, icon: Users, title: `Invitation from ${inv.team.name}`, body: `${inv.team.segment.name}: accept or decline.`, href: "/portal/teams", cta: "Respond", tone: "urgent" });
  for (const s of segs.data ?? []) {
    if (s.registration.status === "interested") continue;
    if (!s.registration.rulesAcknowledged && s.admin.workflow !== "session" && !onlyWatching(s)) todos.push({ id: `rules-${s.slug}`, icon: FileText, title: `Acknowledge ${s.short} rules`, body: "Read and accept the segment rules before competing.", href: `/portal/segments/${s.slug}`, cta: "Open", tone: "normal" });
    if (s.admin.teamBased && !s.team) todos.push({ id: `team-${s.slug}`, icon: Users, title: `Join or create a ${s.short} team`, body: "This segment is team-based.", href: "/portal/teams", cta: "Teams", tone: "normal" });
  }
  for (const s of subs.data ?? []) {
    if (s.status === "draft" || s.status === "changes_requested") todos.push({ id: `sub-${s.segmentSlug}`, icon: FileText, title: s.status === "draft" ? `Finish your ${s.segment.short} draft` : `${s.segment.short}: changes requested`, body: s.title ? `“${s.title}”${s.deadline ? ` · due ${fmtDate(s.deadline)}` : ""}` : "Draft saved.", href: `/portal/submissions/${s.segmentSlug}`, cta: "Continue", tone: s.status === "changes_requested" ? "urgent" : "normal" });
  }

  const steps = t && [
    { label: "Registered", detail: fmtDate(p.createdAt), done: true },
    { label: "Approved", detail: pendingTicket ? "Waiting for review" : t.status === "cancelled" ? "Cancelled" : "Confirmed", done: !pendingTicket && t.status !== "cancelled" },
    { label: "Ticket issued", detail: t.issuedAt ? fmtDate(t.issuedAt) : "After approval", done: !!t.issuedAt && t.status !== "cancelled" },
    { label: "Event day", detail: (event.date ? fmtEventDate(event.date, { day: "numeric", month: "short", year: "numeric" }) : "To be announced"), done: t.status === "checked_in" },
    { label: "Results", detail: "Announced after judging", done: false },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${greeting()} · ${p.ref}`}
        title={<>Hey {p.fullName.split(" ")[0]} <span aria-hidden>👋</span></>}
        description={`SWE-DAY 2027 is on ${event.date ? fmtEventDate(event.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "a date to be announced"}. Here's where your festival stands.`}
      />

      {ticket.error && !t ? <ErrorState error={ticket.error} onRetry={ticket.reload} /> : (
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          {/* Registration status */}
          <Card className={cn("overflow-hidden", !t && "p-5")}>
            {!t ? <LoadingBlock rows={2} /> : (
              <div className="flex h-full flex-col">
                <div className={cn("px-5 py-4", ticketStateUi[t.status].band)}>
                  <p className="text-xs font-bold tracking-widest uppercase opacity-70">Registration status</p>
                  <p className="font-display mt-1 text-2xl font-bold">{pendingTicket ? "Almost there" : t.status === "valid" ? "You're confirmed" : t.status === "checked_in" ? "You're checked in" : ticketStateUi[t.status].headline}</p>
                </div>
                <div className="flex-1 space-y-3 px-5 py-4 text-sm">
                  <p className="text-ink/75">{ticketStateUi[t.status].note}</p>
                  <div className="flex flex-wrap gap-2">
                    <StatusPill status={t.status} />
                    <StatusPill status={p.emailVerified ? "verified" : "pending_verification"} label={p.emailVerified ? "Email verified" : "Email unverified"} />
                  </div>
                  {DEMO_MODE && pendingTicket && (
                    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-ink/30 bg-yellow/25 p-3">
                      <p className="flex-1 text-xs text-ink/70">Demo shortcut: pretend the organizers approved you and verified payment.</p>
                      <Button size="sm" variant="secondary" loading={pending === "approve"} onClick={() => run("approve", () => api.simulateApproval(p.id), "Simulated approval: your ticket is now valid (demo)")}>Simulate approval (demo)</Button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </Card>

          {/* Featured mini ticket */}
          {t ? <MiniTicket ticket={t} participant={p} photo={photo} /> : <Skeleton className="h-56" />}
        </div>
      )}

      {/* Overview */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Segments" icon={<LayoutGrid className="size-4" />} value={segs.data ? segs.data.length : "—"} hint={segs.data ? `${segs.data.filter((s) => ["approved", "registered"].includes(s.registration.status)).length} confirmed` : "Loading…"} />
        <Stat label="Teams" icon={<Users className="size-4" />} value={teams.data ? teams.data.teams.length : "—"} hint={teams.data ? (teams.data.invitations.length ? `${teams.data.invitations.length} invitation(s)` : teams.data.teams[0]?.name ?? "No team yet") : "Loading…"} />
        <Stat label="Submissions" icon={<FileText className="size-4" />} value={subs.data ? subs.data.filter((s) => !["not_started", "draft"].includes(s.status)).length : "—"} hint={subs.data ? `${subs.data.filter((s) => s.status === "draft").length} draft(s)` : "Loading…"} />
        <Stat label="Unread" icon={<Bell className="size-4" />} value={notes.data ? unread : "—"} hint={<Link href="/portal/notifications" className="underline">Open notifications</Link>} accent={unread ? "bg-yellow/40" : "bg-white"} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          {/* Action centre */}
          <Card>
            <CardHeader title="Action centre" description="Things that need you, in order of urgency." action={todos.length > 0 && <Chip>{todos.length} to do</Chip>} />
            <div className="p-3">
              {segs.loading && !segs.data ? <LoadingBlock rows={3} /> : todos.length === 0 ? (
                <div className="flex items-center gap-3 px-3 py-6 text-sm text-ink/70"><Sparkles className="size-5 text-blue" /> You&apos;re all caught up. Nice.</div>
              ) : (
                <ul className="divide-y divide-ink/5">
                  {[...todos].sort((a, b) => ["urgent", "normal", "info"].indexOf(a.tone) - ["urgent", "normal", "info"].indexOf(b.tone)).map((td) => (
                    <li key={td.id} className="flex items-start gap-3 px-3 py-3">
                      <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl border border-ink/10", td.tone === "urgent" ? "bg-coral/40" : td.tone === "normal" ? "bg-yellow/50" : "bg-ice")} aria-hidden><td.icon className="size-4" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold">{td.title}</p>
                        <p className="text-xs text-ink/60">{td.body}</p>
                      </div>
                      {td.href && <Button href={td.href} size="xs" variant="secondary">{td.cta ?? "Open"}</Button>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>

          {/* Announcements */}
          <Card>
            <CardHeader title="Announcements" action={<Link href="/portal/notifications" className="text-sm font-semibold text-blue underline">All updates</Link>} />
            <div className="p-4">
              <Async q={ann} skeleton={<LoadingBlock rows={2} />} empty={(d) => d.length === 0 && <EmptyState title="No announcements yet" icon={<Megaphone className="size-5" />}>Organizer updates will show up here.</EmptyState>}>
                {(list) => (
                  <ul className="space-y-3">
                    {list.slice(0, 4).map((a) => (
                      <li key={a.id} className={cn("rounded-2xl border p-4", a.pinned ? "border-ink bg-yellow/25" : "border-ink/10 bg-paper")}>
                        <div className="flex flex-wrap items-center gap-2">
                          {a.pinned && <Pin className="size-3.5" aria-label="Pinned" />}
                          <p className="font-bold">{a.title}</p>
                          {a.priority !== "normal" && <StatusPill status={a.priority} />}
                          <span className="ml-auto text-xs text-ink/50">{a.publishAt ? timeAgo(a.publishAt) : ""}</span>
                        </div>
                        <p className="mt-1 text-sm text-ink/70">{a.message}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </Async>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          {/* Timeline */}
          <Card>
            <CardHeader title="Your timeline" />
            <div className="p-5">
              {!steps ? <LoadingBlock rows={3} /> : (
                <ol className="relative space-y-5 before:absolute before:top-2 before:bottom-2 before:left-[11px] before:w-0.5 before:bg-ink/10">
                  {steps.map((s, i) => {
                    const current = !s.done && (i === 0 || steps[i - 1].done);
                    return (
                      <li key={s.label} className="relative flex gap-3" aria-current={current ? "step" : undefined}>
                        <span className={cn("relative z-[1] grid size-6 shrink-0 place-items-center rounded-full border-2", s.done ? "border-ink bg-lime" : current ? "border-ink bg-yellow" : "border-ink/20 bg-white")}>
                          {s.done ? <CheckCircle2 className="size-3.5" aria-hidden /> : <Circle className="size-2 fill-current opacity-40" aria-hidden />}
                        </span>
                        <div><p className={cn("text-sm font-bold", !s.done && !current && "text-ink/50")}>{s.label}</p><p className="text-xs text-ink/55">{s.detail}</p></div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </Card>

          {/* My segments */}
          <Card>
            <CardHeader title="My segments" action={<Link href="/portal/segments" className="text-sm font-semibold text-blue underline">Manage</Link>} />
            <div className="p-3">
              <Async q={segs} skeleton={<LoadingBlock rows={2} />} empty={(d) => d.length === 0 && <EmptyState title="No segments yet" action={<Button size="sm" href="/portal/segments">Browse segments</Button>}>Pick the competitions and activities you want to join.</EmptyState>}>
                {(list) => (
                  <ul className="divide-y divide-ink/5">
                    {list.map((s) => (
                      <li key={s.slug}>
                        <Link href={`/portal/segments/${s.slug}`} className="flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-paper">
                          <span className="size-3 shrink-0 rounded-full border border-ink/30" style={{ background: `var(--color-${s.accent})` }} aria-hidden />
                          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{s.name}</span>
                          <StatusPill status={s.registration.status} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Async>
            </div>
          </Card>

          {/* Quick links */}
          <Card className="p-4">
            <h2 className="font-display mb-3 text-lg font-bold">Quick links</h2>
            <div className="grid grid-cols-2 gap-2">
              {([["/portal/ticket", TicketIcon, "My ticket"], ["/portal/schedule", CalendarDays, "Schedule"], ["/portal/teams", Users, "Teams"], ["/portal/submissions", FileText, "Submissions"]] as const).map(([href, I, label]) => (
                <Link key={href} href={href} className="flex items-center gap-2 rounded-xl border border-ink/10 bg-paper px-3 py-2.5 text-sm font-semibold hover:border-ink">
                  <I className="size-4 text-blue" aria-hidden /> {label}
                </Link>
              ))}
            </div>
          </Card>
        </div>
      </div>
      <DemoBanner />
    </div>
  );
}

function MiniTicket({ ticket, participant, photo }: { ticket: Ticket; participant: Participant; photo?: string }) {
  const ui = ticketStateUi[ticket.status];
  return (
    <Link href="/portal/ticket" className="group relative block overflow-hidden rounded-[24px] border-2 border-ink bg-blue text-paper shadow-[var(--shadow-hard)] transition-[translate,box-shadow] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[var(--shadow-hard-sm)]" aria-label={`Open my ticket, ${ui.headline}`}>
      <div className="flex items-start justify-between gap-3 p-5">
        <div className="min-w-0">
          <p className="text-[10px] font-bold tracking-widest text-paper/70 uppercase">{DEMO_MODE ? "E-ticket · Demo · not valid for entry" : "E-ticket"}</p>
          <p className="font-display text-2xl leading-none font-bold">SWE-DAY <span className="text-yellow">2027</span></p>
          <div className="mt-4 flex items-center gap-3">
            <Avatar name={participant.fullName} src={photo} size={40} />
            <div className="min-w-0"><p className="truncate font-semibold">{participant.fullName}</p><p className="font-mono text-xs text-paper/70">{ticket.passNo}</p></div>
          </div>
        </div>
        <div className="grid size-24 shrink-0 place-items-center rounded-xl bg-white p-1.5 text-ink">
          {ui.scannable ? <QRCodeSVG value={qrPayload(ticket)} size={80} level="M" marginSize={0} aria-hidden /> : <span className="px-1 text-center text-[10px] leading-tight font-bold">QR after approval</span>}
        </div>
      </div>
      <div className={cn("flex items-center justify-between px-5 py-2.5 text-sm font-bold text-ink", ui.band)}>
        <span>{ui.headline}</span>
        <span className="flex items-center gap-1">View ticket <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" /></span>
      </div>
    </Link>
  );
}

