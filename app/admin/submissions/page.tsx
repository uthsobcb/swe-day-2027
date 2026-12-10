"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Gavel } from "lucide-react";
import type { SubmissionStatus } from "@/types/platform";
import { api, type SubmissionRow } from "@/services";
import { useServiceQuery } from "@/hooks/use-service";
import { Async, Button, PageHeader, Stat, StatusPill } from "@/components/ui/app-kit";
import { DataTable, col } from "@/components/tables/DataTable";
import { Gate, useSegmentScope } from "@/features/admin-competition/shared";
import { AssignJudges } from "@/features/admin-competition/AssignJudges";
import { fmtDateTime } from "@/lib/platform-utils";

const h = col<SubmissionRow>();
const statuses: SubmissionStatus[] = ["draft", "submitted", "resubmitted", "under_review", "changes_requested", "accepted", "evaluated", "rejected"];

export default function SubmissionsPage() {
  return <Gate perm="submissions.review"><Submissions /></Gate>;
}

function Submissions() {
  const router = useRouter();
  const q = useServiceQuery(() => api.listSubmissionsAdmin(), []);
  const inScope = useSegmentScope();
  const [assigning, setAssigning] = useState<SubmissionRow[] | null>(null);
  const [clearSel, setClearSel] = useState<() => void>(() => () => {});

  const columns = useMemo(() => [
    h.accessor("ref", { header: "Ref", cell: (i) => <span className="font-mono text-xs">{i.getValue()}</span> }),
    h.accessor("title", { header: "Title", cell: (i) => <span className="font-semibold">{i.getValue() || "Untitled"}</span> }),
    h.accessor("segmentName", { header: "Segment", filterFn: "equalsString" }),
    h.accessor("ownerName", { header: "Team / participant" }),
    h.accessor("status", { header: "Status", filterFn: "equalsString", cell: (i) => <StatusPill status={i.getValue()} /> }),
    h.accessor((r) => r.judges.map((j) => j.name).join(", "), { id: "judges", header: "Judges", cell: (i) => i.getValue() || <span className="text-ink/40">Unassigned</span> }),
    h.accessor((r) => (r.judges.length ? r.evaluated / r.judges.length : -1), { id: "evaluated", header: "Evaluated", cell: (i) => { const r = i.row.original; return r.judges.length ? <span className="tabular-nums">{r.evaluated}/{r.judges.length}</span> : "—"; } }),
    h.accessor((r) => r.submittedAt ?? "", { id: "submittedAt", header: "Submitted", sortFn: "text", cell: (i) => (i.getValue() ? fmtDateTime(i.getValue()) : "—") }),
  ], []);

  return (
    <>
      <PageHeader eyebrow="Competitions" title="Submissions" description="Review submitted work, assign judges and track evaluations." />
      <Async q={q}>
        {(all) => {
          const rows = all.filter((s) => inScope(s.segmentSlug));
          const done = rows.filter((r) => r.status !== "draft");
          return (
            <>
              <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label="Submitted" value={done.length} hint={`${rows.length - done.length} drafts`} />
                <Stat label="Unassigned" value={done.filter((r) => !r.judges.length && !["rejected"].includes(r.status)).length} accent="bg-yellow/40" />
                <Stat label="Under review" value={rows.filter((r) => r.status === "under_review").length} />
                <Stat label="Fully evaluated" value={rows.filter((r) => r.judges.length && r.evaluated === r.judges.length).length} accent="bg-lime/40" />
              </div>
              <DataTable
                label="Submissions"
                data={rows}
                columns={columns}
                getRowId={(r) => r.id}
                searchPlaceholder="Search title, ref, team…"
                exportName="submissions"
                exportRow={(r) => ({ ref: r.ref, title: r.title, segment: r.segmentName, owner: r.ownerName, status: r.status, judges: r.judges.map((j) => j.name).join("; "), evaluated: `${r.evaluated}/${r.judges.length}`, submitted: r.submittedAt ?? "" })}
                onRowClick={(r) => router.push(`/admin/submissions/${r.id}`)}
                initialSort={[{ id: "submittedAt", desc: true }]}
                filters={[
                  { columnId: "segmentName", label: "Segment", options: [...new Set(rows.map((r) => r.segmentName))].sort().map((s) => ({ value: s, label: s })) },
                  { columnId: "status", label: "Status", options: statuses.map((s) => ({ value: s, label: s.replace("_", " ") })) },
                ]}
                bulkActions={(sel, clear) => (
                  <Button size="xs" icon={<Gavel className="size-3.5" />} disabled={sel.some((s) => s.status === "draft")} title={sel.some((s) => s.status === "draft") ? "Drafts can't be assigned" : undefined} onClick={() => { setClearSel(() => clear); setAssigning(sel); }}>
                    Assign judges
                  </Button>
                )}
              />
              <AssignJudges open={!!assigning} onClose={() => setAssigning(null)} submissions={assigning ?? []} onDone={clearSel} />
            </>
          );
        }}
      </Async>
    </>
  );
}
