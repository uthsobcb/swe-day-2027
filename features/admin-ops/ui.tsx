"use client";

import { useState, type ReactNode } from "react";
import { Table2, BarChart3 } from "lucide-react";
import type { Permission, StatusEvent } from "@/types/platform";
import { Card, CardHeader, PermissionDenied, StatusPill, labelFor } from "@/components/ui/app-kit";
import { useSession } from "@/hooks/use-service";
import { fmtDateTime } from "@/lib/platform-utils";
import { cn } from "@/lib/accent";

/** Chart palette (brand). Status colors are semantic. */
export const chartColors = ["#3C73BE", "#14213D", "#FCE45C", "#B9F568", "#B5A2FF", "#FF8D86", "#DFEBFF", "#8a8a80"];
export const statusColor: Record<string, string> = {
  approved: "#7ed321", verified: "#7ed321", valid: "#7ed321", pending: "#FCE45C", correction_requested: "#f5a623",
  rejected: "#FF8D86", cancelled: "#d0021b", failed: "#d0021b", refunded: "#9b9b9b", waived: "#B5A2FF",
};

/** Chart wrapper: title, one-line text summary, fixed height, and a "view as table" toggle. */
export function ChartCard({ title, summary, height = 260, table, children, className }: {
  title: string; summary: string; height?: number; table: { columns: string[]; rows: (string | number)[][] }; children: ReactNode; className?: string;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Card className={cn("flex flex-col", className)}>
      <CardHeader
        title={title}
        description={summary}
        action={
          <button onClick={() => setAsTable((v) => !v)} aria-pressed={asTable} className="flex items-center gap-1.5 rounded-full border border-ink/15 px-2.5 py-1 text-xs font-semibold hover:border-ink/40">
            {asTable ? <BarChart3 className="size-3.5" aria-hidden /> : <Table2 className="size-3.5" aria-hidden />}
            {asTable ? "Chart" : "Table"}
          </button>
        }
      />
      <div className="p-4">
        {asTable ? (
          <div className="max-h-[320px] overflow-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{title}</caption>
              <thead><tr>{table.columns.map((c) => <th key={c} scope="col" className="border-b border-ink/10 py-1.5 pr-3 text-xs font-bold text-ink/60 uppercase">{c}</th>)}</tr></thead>
              <tbody>{table.rows.map((r, i) => <tr key={i} className="border-b border-ink/5">{r.map((v, j) => <td key={j} className="py-1.5 pr-3 tabular-nums">{v}</td>)}</tr>)}</tbody>
            </table>
          </div>
        ) : (
          <div role="img" aria-label={`${title}. ${summary}`} style={{ height }}>{children}</div>
        )}
      </div>
    </Card>
  );
}

export function Timeline({ events, empty = "No history yet." }: { events: StatusEvent[]; empty?: string }) {
  if (!events.length) return <p className="text-sm text-ink/55">{empty}</p>;
  return (
    <ol className="relative space-y-3 border-l-2 border-ink/10 pl-4">
      {[...events].reverse().map((e, i) => (
        <li key={i} className="relative">
          <span className="absolute top-1.5 -left-[23px] size-3 rounded-full border-2 border-paper bg-blue" aria-hidden />
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {e.from && <><StatusPill status={e.from} /><span aria-hidden>→</span></>}
            <StatusPill status={e.to} label={labelFor(e.to)} />
          </div>
          <p className="mt-0.5 text-xs text-ink/55">{fmtDateTime(e.at)} · {e.by}</p>
          {e.reason && <p className="mt-0.5 text-sm text-ink/75">“{e.reason}”</p>}
        </li>
      ))}
    </ol>
  );
}

/** Frontend permission gate. NOT a security boundary; the backend must enforce. */
export function RequirePerm({ perm, children }: { perm: Permission; children: ReactNode }) {
  const { user, can } = useSession();
  if (!user) return null;
  if (!can(perm) && user.role !== "super_admin") return <PermissionDenied>This area needs the “{perm}” permission.</PermissionDenied>;
  return <>{children}</>;
}

export const denyHint = (allowed: boolean, perm: string) => (allowed ? undefined : `Requires ${perm} permission`);
export const today = () => new Date().toISOString().slice(0, 10);
