"use client";

import { useRouter } from "next/navigation";
import { CheckCircle2, AlertTriangle, XCircle } from "lucide-react";
import type { RegistrationRow } from "@/services";
import { api } from "@/services";
import { useAction, useServiceQuery, useSession } from "@/hooks/use-service";
import { Async, Chip, ConfirmButton, DemoBanner, LoadingBlock, PageHeader, StatusPill, labelFor } from "@/components/ui/app-kit";
import { DataTable, col } from "@/components/tables/DataTable";
import { RequirePerm } from "@/features/admin-ops/ui";
import { fmtDate } from "@/lib/platform-utils";

const h = col<RegistrationRow>();
const columns = h.columns([
  h.accessor("ref", { header: "Ref", cell: (c) => <span className="font-mono text-xs whitespace-nowrap">{c.getValue()}</span> }),
  h.accessor("name", { header: "Name", cell: (c) => <span className="font-semibold">{c.getValue()}</span> }),
  h.accessor("studentId", { header: "Student ID", cell: (c) => <span className="font-mono text-xs whitespace-nowrap">{c.getValue()}</span> }),
  h.accessor("department", { header: "Department", filterFn: "equalsString" }),
  h.accessor("batch", { header: "Batch" }),
  h.accessor("category", { header: "Category", filterFn: "equalsString" }),
  h.accessor("email", { header: "Email" }),
  h.accessor((r) => r.segments.join(", "), { id: "segments", header: "Segments", enableSorting: false, cell: (c) => <span className="flex flex-wrap gap-1">{c.row.original.segments.map((s) => <Chip key={s}>{s}</Chip>)}</span> }),
  h.accessor("createdAt", { header: "Registered", sortFn: "datetime", cell: (c) => fmtDate(c.getValue()) }),
  h.accessor("status", { header: "Status", filterFn: "equalsString", cell: (c) => <StatusPill status={c.getValue()} /> }),
  h.accessor("payment", { header: "Payment", filterFn: "equalsString", cell: (c) => <StatusPill status={c.getValue()} /> }),
  h.accessor("ticket", { header: "Ticket", filterFn: "equalsString", cell: (c) => <StatusPill status={c.getValue()} /> }),
  h.accessor((r) => (r.checkedIn ? "Yes" : "No"), { id: "checkedIn", header: "Checked in" }),
]);

const opts = (vals: string[]) => vals.map((v) => ({ value: v, label: labelFor(v) }));

function BulkStatus({ rows, clear, status, label, icon, variant }: { rows: RegistrationRow[]; clear: () => void; status: "approved" | "correction_requested" | "rejected"; label: string; icon: React.ReactNode; variant: "success" | "secondary" | "danger" }) {
  const { can, user } = useSession();
  const { run } = useAction();
  const editable = can("participants.edit") || user?.role === "super_admin";
  return (
    <ConfirmButton
      size="xs"
      variant={variant}
      icon={icon}
      disabled={!editable}
      title={editable ? undefined : "Requires participants.edit permission"}
      confirm={{
        title: `${label} ${rows.length} registration${rows.length > 1 ? "s" : ""}?`,
        description: "Each participant is notified and the change is recorded in the audit log. Ticket status updates automatically.",
        confirmLabel: label,
        tone: status === "rejected" ? "danger" : "default",
        requireReason: true,
      }}
      onConfirm={async (reason) => {
        const ok = await run("bulk", () => api.setRegistrationStatusBulk(rows.map((x) => x.id), status, reason).then(() => true), `${rows.length} registration(s) updated`);
        if (ok) clear();
        return ok ?? false;
      }}
    >
      {label}
    </ConfirmButton>
  );
}

export function RegistrationsView() {
  const router = useRouter();
  const q = useServiceQuery(() => api.listRegistrations(), []);

  return (
    <RequirePerm perm="participants.view">
      <PageHeader eyebrow="Participants" title="Registrations" description="Review, approve and manage event registrations." />
      <DemoBanner className="mb-4" />
      <Async q={q} skeleton={<LoadingBlock rows={8} />}>
        {(rows) => {
          const departments = [...new Set(rows.map((r) => r.department))].sort();
          return (
            <DataTable
              data={rows}
              columns={columns}
              getRowId={(r) => r.id}
              label="Registrations"
              searchPlaceholder="Name, ref, student ID, email…"
              filters={[
                { columnId: "status", label: "Status", options: opts(["pending", "approved", "correction_requested", "rejected", "cancelled"]) },
                { columnId: "payment", label: "Payment", options: opts(["pending", "verified", "rejected", "refunded", "failed", "waived"]) },
                { columnId: "ticket", label: "Ticket", options: opts(["registration_pending", "payment_pending", "verification_pending", "valid", "checked_in", "suspended", "cancelled"]) },
                { columnId: "category", label: "Category", options: ["Student", "Faculty", "Alumni", "Guest"].map((v) => ({ value: v, label: v })) },
                { columnId: "department", label: "Department", options: departments.map((v) => ({ value: v, label: v })) },
              ]}
              initialSort={[{ id: "createdAt", desc: true }]}
              initialHidden={["email", "batch", "checkedIn"]}
              exportName="registrations"
              exportRow={(r) => ({ ref: r.ref, name: r.name, studentId: r.studentId, department: r.department, batch: r.batch, category: r.category, email: r.email, segments: r.segments, registered: r.createdAt, status: r.status, payment: r.payment, ticket: r.ticket, checkedIn: r.checkedIn })}
              onRowClick={(r) => router.push(`/admin/registrations/${r.participantId}`)}
              bulkActions={(sel, clear) => (
                <>
                  <BulkStatus rows={sel} clear={clear} status="approved" label="Approve" icon={<CheckCircle2 className="size-3.5" />} variant="success" />
                  <BulkStatus rows={sel} clear={clear} status="correction_requested" label="Request correction" icon={<AlertTriangle className="size-3.5" />} variant="secondary" />
                  <BulkStatus rows={sel} clear={clear} status="rejected" label="Reject" icon={<XCircle className="size-3.5" />} variant="danger" />
                </>
              )}
            />
          );
        }}
      </Async>
    </RequirePerm>
  );
}
