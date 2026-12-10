"use client";

import type { AuditLog } from "@/types/platform";
import { api } from "@/services";
import { useServiceQuery } from "@/hooks/use-service";
import { Async, Chip, LoadingBlock, Notice, PageHeader } from "@/components/ui/app-kit";
import { DataTable, col } from "@/components/tables/DataTable";
import { RequirePerm } from "@/features/admin-ops/ui";
import { roleLabel } from "@/config/roles";
import { fmtDateTime } from "@/lib/platform-utils";

const h = col<AuditLog>();
const columns = h.columns([
  h.accessor("at", { header: "Time", sortFn: "datetime", cell: (c) => <time dateTime={c.getValue()} className="whitespace-nowrap">{fmtDateTime(c.getValue())}</time> }),
  h.accessor("actorName", { header: "Actor", cell: (c) => <span className="font-semibold">{c.getValue()}</span> }),
  h.accessor("role", { header: "Role", filterFn: "equalsString", cell: (c) => roleLabel[c.getValue()] }),
  h.accessor("action", { header: "Action", cell: (c) => <Chip className="font-mono">{c.getValue()}</Chip> }),
  h.accessor((r) => r.action.split(".")[0], { id: "area", header: "Area", filterFn: "equalsString" }),
  h.accessor("resource", { header: "Resource", filterFn: "equalsString" }),
  h.accessor("resourceRef", { header: "Reference", cell: (c) => <span className="font-mono text-xs whitespace-nowrap">{c.getValue()}</span> }),
  h.accessor((r) => (r.prev || r.next ? `${r.prev ?? "—"} → ${r.next ?? "—"}` : ""), { id: "change", header: "Change", enableSorting: false, cell: (c) => <span className="line-clamp-2 max-w-64 text-xs text-ink/65">{c.getValue()}</span> }),
  h.accessor((r) => r.reason ?? "", { id: "reason", header: "Reason", cell: (c) => <span className="line-clamp-2 max-w-64 text-xs">{c.getValue()}</span> }),
]);

export function AuditLogsView() {
  const q = useServiceQuery(() => api.listAuditLogs(), []);
  return (
    <RequirePerm perm="records.export">
      <PageHeader eyebrow="System" title="Audit logs" description="Every staff action that changes a record: who, what, when and why." />
      <Notice className="mb-4">Logs are append-only. In this demo they live in your browser and reset with the demo data.</Notice>
      <Async q={q} skeleton={<LoadingBlock rows={8} />}>
        {(rows) => {
          const uniq = (vals: string[]) => [...new Set(vals)].sort().map((v) => ({ value: v, label: v }));
          return (
            <DataTable
              data={rows}
              columns={columns}
              getRowId={(r) => r.id}
              label="Audit logs"
              searchPlaceholder="Actor, action, reference, reason…"
              filters={[
                { columnId: "area", label: "Area", options: uniq(rows.map((r) => r.action.split(".")[0])) },
                { columnId: "resource", label: "Resource", options: uniq(rows.map((r) => r.resource)) },
                { columnId: "role", label: "Role", options: [...new Set(rows.map((r) => r.role))].map((v) => ({ value: v, label: roleLabel[v] })) },
              ]}
              initialSort={[{ id: "at", desc: true }]}
              pageSize={25}
              exportName="audit-logs"
              exportRow={(r) => ({ time: r.at, actor: r.actorName, role: r.role, action: r.action, resource: r.resource, reference: r.resourceRef, previous: r.prev ?? "", next: r.next ?? "", reason: r.reason ?? "" })}
            />
          );
        }}
      </Async>
    </RequirePerm>
  );
}
