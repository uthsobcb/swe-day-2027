"use client";

import { useRouter } from "next/navigation";
import type { RegistrationRow } from "@/services";
import { api } from "@/services";
import { useServiceQuery } from "@/hooks/use-service";
import { Async, Avatar, DemoBanner, LoadingBlock, PageHeader, Stat, StatusPill } from "@/components/ui/app-kit";
import { DataTable, col } from "@/components/tables/DataTable";
import { RequirePerm } from "@/features/admin-ops/ui";
import { fmtDate } from "@/lib/platform-utils";

type Row = RegistrationRow & { phone: string; accountStatus: string; emailVerified: string; tshirt: string };

const h = col<Row>();
const columns = h.columns([
  h.accessor("name", { header: "Name", cell: (c) => <span className="flex items-center gap-2.5"><Avatar name={c.getValue()} size={28} /><span className="font-semibold">{c.getValue()}</span></span> }),
  h.accessor("ref", { header: "Ref", cell: (c) => <span className="font-mono text-xs whitespace-nowrap">{c.getValue()}</span> }),
  h.accessor("studentId", { header: "Student ID", cell: (c) => <span className="font-mono text-xs whitespace-nowrap">{c.getValue()}</span> }),
  h.accessor("category", { header: "Category", filterFn: "equalsString" }),
  h.accessor("department", { header: "Department", filterFn: "equalsString" }),
  h.accessor("batch", { header: "Batch", filterFn: "equalsString" }),
  h.accessor("email", { header: "Email" }),
  h.accessor("phone", { header: "Phone" }),
  h.accessor("tshirt", { header: "T-shirt" }),
  h.accessor("emailVerified", { header: "Email verified", filterFn: "equalsString" }),
  h.accessor("accountStatus", { header: "Account", filterFn: "equalsString", cell: (c) => <StatusPill status={c.getValue()} /> }),
  h.accessor("createdAt", { header: "Joined", sortFn: "datetime", cell: (c) => fmtDate(c.getValue()) }),
]);

export function ParticipantsView() {
  const router = useRouter();
  // ponytail: N+1 join (parallel, in-memory demo). Add a listParticipants() endpoint for a real backend.
  const q = useServiceQuery(async () => {
    const rows = await api.listRegistrations();
    const details = await Promise.all(rows.map((r) => api.getParticipant(r.participantId)));
    return rows.map((r, i): Row => ({ ...r, phone: details[i].phone, accountStatus: details[i].accountStatus, emailVerified: details[i].emailVerified ? "Yes" : "No", tshirt: details[i].tshirt || "—" }));
  }, []);

  return (
    <RequirePerm perm="participants.view">
      <PageHeader eyebrow="Participants" title="People directory" description="Every participant account, with contact and account status." />
      <DemoBanner className="mb-4">Fictional people with synthetic IDs, emails and phone numbers.</DemoBanner>
      <Async q={q} skeleton={<LoadingBlock rows={8} />}>
        {(rows) => {
          const uniq = (k: keyof Row) => [...new Set(rows.map((r) => String(r[k])))].sort().map((v) => ({ value: v, label: v }));
          return (
            <>
              <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                <Stat label="Accounts" value={rows.length} />
                <Stat label="Email verified" value={rows.filter((r) => r.emailVerified === "Yes").length} />
                <Stat label="Students" value={rows.filter((r) => r.category === "Student").length} />
                <Stat label="Suspended" value={rows.filter((r) => r.accountStatus === "suspended").length} />
              </div>
              <DataTable
                data={rows}
                columns={columns}
                getRowId={(r) => r.participantId}
                label="Participants"
                searchPlaceholder="Name, ref, student ID, email, phone…"
                filters={[
                  { columnId: "category", label: "Category", options: uniq("category") },
                  { columnId: "department", label: "Department", options: uniq("department") },
                  { columnId: "batch", label: "Batch", options: uniq("batch") },
                  { columnId: "accountStatus", label: "Account", options: uniq("accountStatus") },
                  { columnId: "emailVerified", label: "Email verified", options: uniq("emailVerified") },
                ]}
                initialHidden={["phone", "tshirt", "batch"]}
                initialSort={[{ id: "name", desc: false }]}
                exportName="participants"
                exportRow={(r) => ({ ref: r.ref, name: r.name, studentId: r.studentId, category: r.category, department: r.department, batch: r.batch, email: r.email, phone: r.phone, tshirt: r.tshirt, emailVerified: r.emailVerified, account: r.accountStatus, joined: r.createdAt })}
                onRowClick={(r) => router.push(`/admin/registrations/${r.participantId}`)}
              />
            </>
          );
        }}
      </Async>
    </RequirePerm>
  );
}
