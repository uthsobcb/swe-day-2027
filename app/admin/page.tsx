"use client";

import Link from "next/link";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ClipboardList, CreditCard, Megaphone, QrCode, Ticket, Users, FileText, Gavel, UsersRound, Gauge } from "lucide-react";
import { api } from "@/services";
import { DEMO_MODE } from "@/lib/demo-mode";
import { useServiceQuery, useSession } from "@/hooks/use-service";
import { Async, Button, Card, CardHeader, DemoBanner, Notice, PageHeader, Progress, Skeleton, Stat, labelFor } from "@/components/ui/app-kit";
import { ChartCard, chartColors, statusColor } from "@/features/admin-ops/ui";
import { PLANNED_CAPACITY } from "@/config/demo";
import { accentHex } from "@/lib/accent";
import { fmtDateTime, timeAgo } from "@/lib/platform-utils";

const axis = { fontSize: 11, fill: "#151515aa" };

export default function AdminDashboard() {
  const { user } = useSession();
  const q = useServiceQuery(() => api.getAdminAnalytics(), []);
  const logs = useServiceQuery(() => api.listAuditLogs(), []);

  return (
    <>
      <PageHeader
        eyebrow="Admin · Overview"
        title={`Hello, ${user?.name.split(" ")[0] ?? "organizer"}`}
        description="Registration, payments, check-in and competition progress for SWE-DAY 2027."
        actions={<Button variant="secondary" size="sm" href="/admin/reports">Reports</Button>}
      />
      <DemoBanner className="mb-5" />
      {user?.role === "coordinator" && (
        <Notice className="mb-5" title="Coordinator view">
          You coordinate {user.segmentScopes.join(", ") || "no segments yet"}. Event-wide figures are shown for context; your actions are limited to your segments.
        </Notice>
      )}

      <Async
        q={q}
        skeleton={<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-28" />)}</div>}
      >
        {(a) => {
          const t = a.totals;
          const total = a.registrationStatus.reduce((s, x) => s + x.count, 0);
          return (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Registrations" value={t.registrations} icon={<ClipboardList className="size-4" />} hint={`${t.pending} awaiting review`} />
                <Stat label="Confirmed" value={t.confirmed} icon={<Users className="size-4" />} accent="bg-lime/40" hint="Approved registrations" />
                <Stat label="Payments verified" value={t.paymentsVerified} icon={<CreditCard className="size-4" />} hint={`${t.paymentsPending} pending verification`} />
                <Stat label="Tickets issued" value={t.ticketsIssued} icon={<Ticket className="size-4" />} hint={`${t.checkedIn} checked in${DEMO_MODE ? " (rehearsal data)" : ""}`} />
                <Stat label="Active teams" value={t.activeTeams} icon={<UsersRound className="size-4" />} />
                <Stat label="Submissions" value={t.submissions} icon={<FileText className="size-4" />} hint="Submitted, excluding drafts" />
                <Stat label="Pending evaluations" value={t.pendingEvaluations} icon={<Gavel className="size-4" />} accent={t.pendingEvaluations ? "bg-yellow/40" : "bg-white"} />
                <div className="rounded-2xl border border-ink/10 bg-white p-4">
                  <div className="flex items-center justify-between text-sm font-medium text-ink/65"><span>Planning reference</span><Gauge className="size-4 text-ink/45" aria-hidden /></div>
                  <div className="font-display mt-2 text-3xl font-bold tabular-nums">{t.confirmed}<span className="text-lg text-ink/45"> / {PLANNED_CAPACITY.toLocaleString()}</span></div>
                  <Progress value={t.confirmed} max={PLANNED_CAPACITY} className="mt-2" label="Confirmed against planned attendance" />
                  <p className="mt-1.5 text-xs text-ink/55">Planned attendance target, not a registration count or a cap.</p>
                </div>
              </div>

              <Card>
                <CardHeader title="Quick actions" />
                <div className="flex flex-wrap gap-2 p-4">
                  <Button size="sm" href="/admin/registrations" icon={<ClipboardList className="size-4" />}>Review pending registrations ({t.pending})</Button>
                  <Button size="sm" variant="secondary" href="/admin/payments" icon={<CreditCard className="size-4" />}>Verify payments ({t.paymentsPending})</Button>
                  <Button size="sm" variant="accent" href="/admin/check-in" icon={<QrCode className="size-4" />}>Open scanner</Button>
                  <Button size="sm" variant="secondary" href="/admin/announcements" icon={<Megaphone className="size-4" />}>Send announcement</Button>
                </div>
              </Card>

              <div className="grid gap-4 lg:grid-cols-2">
                <ChartCard
                  title="Registration growth"
                  summary={`${total} registrations over ${a.growth.length} days; peak ${Math.max(0, ...a.growth.map((g) => g.count))} in a day.`}
                  table={{ columns: ["Date", "New", "Cumulative"], rows: a.growth.map((g) => [g.date, g.count, g.cumulative]) }}
                >
                  <ResponsiveContainer>
                    <AreaChart data={a.growth} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#15151515" />
                      <XAxis dataKey="date" tick={axis} tickFormatter={(d: string) => d.slice(5)} />
                      <YAxis tick={axis} allowDecimals={false} />
                      <Tooltip />
                      <Area type="monotone" dataKey="cumulative" name="Cumulative" stroke={chartColors[0]} fill={chartColors[6]} strokeWidth={2} />
                      <Area type="monotone" dataKey="count" name="New per day" stroke={chartColors[1]} fill="transparent" strokeWidth={1.5} />
                    </AreaChart>
                  </ResponsiveContainer>
                </ChartCard>

                <ChartCard
                  title="Registration status"
                  summary={a.registrationStatus.map((s) => `${labelFor(s.name)} ${s.count}`).join(", ")}
                  table={{ columns: ["Status", "Count"], rows: a.registrationStatus.map((s) => [labelFor(s.name), s.count]) }}
                >
                  <ResponsiveContainer>
                    <PieChart>
                      <Pie data={a.registrationStatus.map((s) => ({ ...s, label: labelFor(s.name) }))} dataKey="count" nameKey="label" innerRadius="55%" outerRadius="85%" paddingAngle={2} stroke="#fff">
                        {a.registrationStatus.map((s) => <Cell key={s.name} fill={statusColor[s.name] ?? "#ccc"} />)}
                      </Pie>
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                    </PieChart>
                  </ResponsiveContainer>
                </ChartCard>

                <ChartCard
                  title="Registrations by segment"
                  summary={`Most popular: ${[...a.bySegment].sort((x, y) => y.count - x.count).slice(0, 3).map((s) => `${s.name} (${s.count})`).join(", ")}.`}
                  height={320}
                  table={{ columns: ["Segment", "Registrations"], rows: a.bySegment.map((s) => [s.name, s.count]) }}
                >
                  <ResponsiveContainer>
                    <BarChart data={a.bySegment} layout="vertical" margin={{ top: 0, right: 12, left: 8, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#15151515" horizontal={false} />
                      <XAxis type="number" tick={axis} allowDecimals={false} />
                      <YAxis type="category" dataKey="name" tick={axis} width={96} />
                      <Tooltip />
                      <Bar dataKey="count" name="Registrations" radius={[0, 6, 6, 0]} stroke="#151515" strokeWidth={1}>
                        {a.bySegment.map((s) => <Cell key={s.slug} fill={accentHex[s.accent]} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </ChartCard>

                <ChartCard
                  title="Participants by department"
                  summary={`${a.byDepartment[0]?.name ?? "—"} leads with ${a.byDepartment[0]?.count ?? 0}.`}
                  height={320}
                  table={{ columns: ["Department", "Participants"], rows: a.byDepartment.map((s) => [s.name, s.count]) }}
                >
                  <ResponsiveContainer>
                    <BarChart data={a.byDepartment} layout="vertical" margin={{ top: 0, right: 12, left: 8, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#15151515" horizontal={false} />
                      <XAxis type="number" tick={axis} allowDecimals={false} />
                      <YAxis type="category" dataKey="name" tick={axis} width={150} tickFormatter={(n: string) => (n.length > 22 ? n.slice(0, 21) + "…" : n)} />
                      <Tooltip />
                      <Bar dataKey="count" name="Participants" fill={chartColors[0]} radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartCard>

                <ChartCard
                  title="Payment status"
                  summary={a.paymentStatus.map((s) => `${labelFor(s.name)} ${s.count}`).join(", ") + (DEMO_MODE ? ". Sample amounts only." : ".")}
                  table={{ columns: ["Status", "Count"], rows: a.paymentStatus.map((s) => [labelFor(s.name), s.count]) }}
                >
                  <ResponsiveContainer>
                    <BarChart data={a.paymentStatus.map((s) => ({ ...s, label: labelFor(s.name) }))} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#15151515" vertical={false} />
                      <XAxis dataKey="label" tick={axis} />
                      <YAxis tick={axis} allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="count" name="Payments" radius={[6, 6, 0, 0]} stroke="#151515" strokeWidth={1}>
                        {a.paymentStatus.map((s) => <Cell key={s.name} fill={statusColor[s.name] ?? "#ccc"} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </ChartCard>

                <ChartCard
                  title="Submission completion"
                  summary={a.submissionCompletion.map((s) => `${s.name}: ${s.submitted} submitted, ${s.draft} drafts`).join("; ")}
                  table={{ columns: ["Segment", "Submitted", "Draft"], rows: a.submissionCompletion.map((s) => [s.name, s.submitted, s.draft]) }}
                >
                  <ResponsiveContainer>
                    <BarChart data={a.submissionCompletion} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#15151515" vertical={false} />
                      <XAxis dataKey="name" tick={axis} />
                      <YAxis tick={axis} allowDecimals={false} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="submitted" name="Submitted" stackId="s" fill={chartColors[0]} />
                      <Bar dataKey="draft" name="Draft" stackId="s" fill={chartColors[2]} radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartCard>

                <ChartCard
                  className="lg:col-span-2"
                  title={DEMO_MODE ? "Check-ins by hour (rehearsal data)" : "Check-ins by hour"}
                  summary={a.checkInsByHour.length ? `${t.checkedIn} main-entry check-ins; busiest hour ${[...a.checkInsByHour].sort((x, y) => y.count - x.count)[0].hour}.` : "No check-ins yet."}
                  height={220}
                  table={{ columns: ["Hour", "Check-ins"], rows: a.checkInsByHour.map((h) => [h.hour, h.count]) }}
                >
                  <ResponsiveContainer>
                    <BarChart data={a.checkInsByHour} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#15151515" vertical={false} />
                      <XAxis dataKey="hour" tick={axis} />
                      <YAxis tick={axis} allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="count" name="Check-ins" fill={chartColors[1]} radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartCard>
              </div>
            </div>
          );
        }}
      </Async>

      <Card className="mt-6">
        <CardHeader title="Recent activity" description="Latest audited staff actions" action={<Link href="/admin/audit-logs" className="text-sm font-semibold text-blue hover:underline">All logs</Link>} />
        <Async q={logs} skeleton={<div className="p-4"><Skeleton className="h-40" /></div>}>
          {(l) => (
            <ul className="divide-y divide-ink/5">
              {l.slice(0, 8).map((x) => (
                <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                  <span><strong>{x.actorName}</strong> <span className="font-mono text-xs text-ink/60">{x.action}</span> {x.resource} <span className="font-mono">{x.resourceRef}</span>{x.reason && <span className="text-ink/60">: “{x.reason}”</span>}</span>
                  <time dateTime={x.at} title={fmtDateTime(x.at)} className="text-xs text-ink/50">{timeAgo(x.at)}</time>
                </li>
              ))}
              {l.length === 0 && <li className="px-5 py-6 text-sm text-ink/55">No activity yet.</li>}
            </ul>
          )}
        </Async>
      </Card>
    </>
  );
}
