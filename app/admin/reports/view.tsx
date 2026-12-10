"use client";

import { useState } from "react";
import { Download, FileSpreadsheet, Loader2 } from "lucide-react";
import type { Permission } from "@/types/platform";
import { api } from "@/services";
import { useSession } from "@/hooks/use-service";
import { Button, Card, Notice, PageHeader } from "@/components/ui/app-kit";
import { toast } from "@/components/ui/toast";
import { RequirePerm, today } from "@/features/admin-ops/ui";
import { downloadFile, toCSV } from "@/lib/platform-utils";

type Report = { id: string; title: string; description: string; perm?: Permission; build: () => Promise<Record<string, unknown>[]> };

const reports: Report[] = [
  {
    id: "registrations", title: "Registrations", description: "Every registration with status, payment, ticket and segments.",
    build: async () => (await api.listRegistrations()).map((r) => ({ ref: r.ref, name: r.name, studentId: r.studentId, department: r.department, batch: r.batch, category: r.category, email: r.email, segments: r.segments, registered: r.createdAt, status: r.status, payment: r.payment, ticket: r.ticket, checkedIn: r.checkedIn })),
  },
  {
    id: "participants", title: "Participant contacts", description: "Names, contacts, T-shirt sizes, dietary and accessibility needs.", perm: "participants.view",
    build: async () => {
      const rows = await api.listRegistrations();
      const ps = await Promise.all(rows.map((r) => api.getParticipant(r.participantId)));
      return ps.map((p) => ({ ref: p.ref, name: p.fullName, email: p.email, phone: p.phone, category: p.category, department: p.department, batch: p.batch, tshirt: p.tshirt, dietary: p.dietary, accessibility: p.accessibility, account: p.accountStatus }));
    },
  },
  {
    id: "payments", title: "Payments (sample amounts)", description: "Payment records. Amounts are demo samples, not announced fees.", perm: "payments.manage",
    build: async () => (await api.listPayments()).map((p) => ({ ref: p.ref, participant: p.name, registration: p.registrationRef, method: p.method, expected_sample: p.expected, received_sample: p.received, transaction: p.transactionRef, status: p.status })),
  },
  {
    id: "tickets", title: "Tickets", description: "Pass numbers, status and version. QR credentials are excluded.",
    build: async () => (await api.listTickets()).map((t) => ({ passNo: t.passNo, participant: t.name, category: t.category, status: t.status, version: t.version, issued: t.issuedAt ?? "", checkpointsScanned: t.checkIns.map((c) => c.checkpoint) })),
  },
  {
    id: "check-ins", title: "Check-ins", description: "Every checkpoint scan with time, volunteer and location.", perm: "tickets.verify",
    build: async () => (await api.listCheckIns()).map((c) => ({ time: c.at, participant: c.name, passNo: c.passNo, checkpoint: c.checkpoint, location: c.location, by: c.by })),
  },
  {
    id: "segments", title: "Segment summary", description: "Registrations, teams and submissions per segment.",
    build: async () => {
      const [segs, a, teams, subs] = await Promise.all([api.getSegments({ includeUnpublished: true }), api.getAdminAnalytics(), api.listTeamsAdmin(), api.listSubmissionsAdmin()]);
      return segs.map((s) => ({ segment: s.name, category: s.category, registration: s.admin.registration, submissions: s.admin.submissions, registrations: a.bySegment.find((x) => x.slug === s.slug)?.count ?? 0, teams: teams.filter((t) => t.segmentSlug === s.slug).length, submitted: subs.filter((x) => x.segmentSlug === s.slug && !["draft", "not_started"].includes(x.status)).length }));
    },
  },
  {
    id: "teams", title: "Teams", description: "Teams with members, leader and status.", perm: "segments.manage",
    build: async () => (await api.listTeamsAdmin()).map((t) => ({ ref: t.ref, name: t.name, segment: t.segment.name, status: t.status, leader: t.members.find((m) => m.role === "leader")?.name ?? "", members: t.members.map((m) => m.name), size: t.members.length, flagged: t.flagged ?? "" })),
  },
  {
    id: "submissions", title: "Submissions", description: "Submission status, judges assigned and evaluations completed.", perm: "submissions.review",
    build: async () => (await api.listSubmissionsAdmin()).map((s) => ({ ref: s.ref, title: s.title, segment: s.segmentName, owner: s.ownerName, status: s.status, submittedAt: s.submittedAt ?? "", judges: s.judges.map((j) => j.name), evaluated: s.evaluated })),
  },
  {
    id: "results", title: "Results (internal)", description: "Aggregated scores and ranks per segment, including unpublished drafts. Internal only.", perm: "results.publish",
    build: async () => {
      const slugs = ["ai-hackathon", "research-poster", "project-showcase", "bug-hunting"];
      const all = await Promise.all(slugs.map((s) => api.getResults(s)));
      return all.flatMap(({ set, rows }) => rows.map((r) => ({ segment: set.segmentSlug, resultStatus: set.status, rank: r.rank ?? "", title: r.title, owner: r.ownerName, aggregate: r.aggregate ?? "", complete: r.complete, judgeScores: r.judgeScores.map((j) => `${j.judgeName}: ${j.total ?? "pending"}`), award: r.award ?? "" })));
    },
  },
  {
    id: "audit-logs", title: "Audit logs", description: "All audited staff actions with reasons.",
    build: async () => (await api.listAuditLogs()).map((l) => ({ time: l.at, actor: l.actorName, role: l.role, action: l.action, resource: l.resource, reference: l.resourceRef, previous: l.prev ?? "", next: l.next ?? "", reason: l.reason ?? "" })),
  },
];

export function ReportsView() {
  const { can, user } = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  const allowed = (p?: Permission) => !p || can(p) || user?.role === "super_admin";

  const run = async (r: Report) => {
    setBusy(r.id);
    try {
      const rows = await r.build();
      if (!rows.length) return toast(`${r.title}: no records to export`, "info");
      downloadFile(`swe-day-2027-${r.id}-${today()}.csv`, toCSV(rows));
      toast(`${r.title}: ${rows.length} rows exported`, "success");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <RequirePerm perm="records.export">
      <PageHeader eyebrow="System" title="Reports" description="Download CSV exports. Files are generated in your browser from the demo data." />
      <Notice tone="warning" className="mb-5" title="Handle exports with care">Exports contain personal information (fictional in this demo). Store them securely and delete them when no longer needed.</Notice>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {reports.map((r) => {
          const ok = allowed(r.perm);
          return (
            <li key={r.id}>
              <Card className="flex h-full flex-col p-5">
                <FileSpreadsheet className="size-6 text-blue" aria-hidden />
                <h2 className="font-display mt-3 text-lg font-bold">{r.title}</h2>
                <p className="mt-1 flex-1 text-sm text-ink/60">{r.description}</p>
                <Button className="mt-4 self-start" size="sm" variant="secondary" disabled={!ok || busy !== null} title={ok ? undefined : `Requires ${r.perm} permission`} icon={busy === r.id ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} onClick={() => run(r)}>
                  {ok ? "Download CSV" : "No access"}
                </Button>
              </Card>
            </li>
          );
        })}
      </ul>
    </RequirePerm>
  );
}
