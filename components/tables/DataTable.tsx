"use client";

/**
 * Generic admin table on TanStack Table v9: global search, column filters, sorting,
 * pagination, column visibility, row selection, bulk actions, CSV export.
 * Pages build columns with `col<Row>()` and never touch table internals.
 */
import { useMemo, useState, type ReactNode } from "react";
import type { RowData } from "@tanstack/react-table";
import {
  createColumnHelper, tableFeatures, useTable,
  rowSortingFeature, columnFilteringFeature, globalFilteringFeature, rowPaginationFeature, rowSelectionFeature, columnVisibilityFeature,
  createSortedRowModel, createFilteredRowModel, createPaginatedRowModel,
  sortFn_alphanumeric, sortFn_basic, sortFn_datetime, sortFn_text,
  filterFn_includesString, filterFn_equals, filterFn_arrIncludes, filterFn_equalsString,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Columns3, Download, X } from "lucide-react";
import { Button, EmptyState, SearchInput, inputCls } from "@/components/ui/app-kit";
import { cn } from "@/lib/accent";
import { downloadFile, toCSV } from "@/lib/platform-utils";

export const dtFeatures = tableFeatures({
  rowSortingFeature,
  columnFilteringFeature,
  globalFilteringFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  columnVisibilityFeature,
  sortedRowModel: createSortedRowModel(),
  filteredRowModel: createFilteredRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic, datetime: sortFn_datetime, text: sortFn_text },
  filterFns: { includesString: filterFn_includesString, equals: filterFn_equals, arrIncludes: filterFn_arrIncludes, equalsString: filterFn_equalsString },
});

/** Column helper bound to the shared feature set. Call at module scope: `const h = col<Row>()`. */
export const col = <Row extends RowData>() => createColumnHelper<typeof dtFeatures, Row>();

export type TableFilter = { columnId: string; label: string; options: { value: string; label: string }[] };

type Props<Row extends RowData> = {
  data: Row[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: any[];
  getRowId: (r: Row) => string;
  label: string;
  searchPlaceholder?: string;
  filters?: TableFilter[];
  bulkActions?: (rows: Row[], clear: () => void) => ReactNode;
  toolbar?: ReactNode;
  exportName?: string;
  /** Map a row to CSV record. Defaults to visible accessor columns. */
  exportRow?: (r: Row) => Record<string, unknown>;
  onRowClick?: (r: Row) => void;
  pageSize?: number;
  initialSort?: { id: string; desc: boolean }[];
  initialHidden?: string[];
  empty?: ReactNode;
  selectable?: boolean;
};

export function DataTable<Row extends RowData>({
  data, columns, getRowId, label, searchPlaceholder = "Search…", filters = [], bulkActions, toolbar, exportName, exportRow, onRowClick, pageSize = 10,
  initialSort = [], initialHidden = [], empty, selectable = !!bulkActions,
}: Props<Row>) {
  const allColumns = useMemo(() => {
    if (!selectable) return columns;
    const h = col<Row>();
    return [
      h.display({
        id: "_select",
        enableHiding: false,
        header: ({ table }) => (
          <input
            type="checkbox"
            aria-label="Select all rows on this page"
            className="size-4 accent-blue"
            checked={table.getIsAllPageRowsSelected()}
            ref={(el) => void (el && (el.indeterminate = table.getIsSomePageRowsSelected()))}
            onChange={(e) => table.toggleAllPageRowsSelected(e.target.checked)}
          />
        ),
        cell: ({ row }) => (
          <input type="checkbox" aria-label="Select row" className="size-4 accent-blue" checked={row.getIsSelected()} onClick={(e) => e.stopPropagation()} onChange={(e) => row.toggleSelected(e.target.checked)} />
        ),
      }),
      ...columns,
    ];
  }, [columns, selectable]);

  const table = useTable({
    features: dtFeatures,
    columns: allColumns,
    data,
    getRowId: (r: Row) => getRowId(r),
    globalFilterFn: "includesString",
    autoResetPageIndex: true,
    initialState: {
      pagination: { pageIndex: 0, pageSize },
      sorting: initialSort,
      columnVisibility: Object.fromEntries(initialHidden.map((id) => [id, false])),
    },
  });

  const [showCols, setShowCols] = useState(false);
  const state = table.state;
  const filtered = table.getFilteredRowModel().rows;
  const selected = table.getSelectedRowModel().rows.map((r) => r.original);
  const rows = table.getRowModel().rows;
  const { pageIndex, pageSize: size } = state.pagination;
  const activeFilters = state.columnFilters.length + (state.globalFilter ? 1 : 0);

  const exportCsv = (onlySelected: boolean) => {
    const src = onlySelected ? table.getSelectedRowModel().rows : filtered;
    const leaf = table.getAllLeafColumns().filter((c) => c.id !== "_select" && c.getIsVisible() && c.accessorFn);
    const records = src.map((r) =>
      exportRow ? exportRow(r.original) : Object.fromEntries(leaf.map((c) => [typeof c.columnDef.header === "string" ? c.columnDef.header : c.id, r.getValue(c.id)])),
    );
    downloadFile(`${exportName ?? "export"}-${new Date().toISOString().slice(0, 10)}.csv`, toCSV(records));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={(state.globalFilter as string) ?? ""} onChange={(v) => table.setGlobalFilter(v)} placeholder={searchPlaceholder} label={`Search ${label}`} className="w-full sm:w-72" />
        {filters.map((f) => (
          <select
            key={f.columnId}
            aria-label={`Filter by ${f.label}`}
            className={cn(inputCls.replace("w-full", ""), "w-auto py-2 pr-8")}
            value={(table.getColumn(f.columnId)?.getFilterValue() as string) ?? ""}
            onChange={(e) => table.getColumn(f.columnId)?.setFilterValue(e.target.value || undefined)}
          >
            <option value="">{f.label}: all</option>
            {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        ))}
        {activeFilters > 0 && (
          <Button variant="ghost" size="sm" icon={<X className="size-4" />} onClick={() => { table.setGlobalFilter(""); table.resetColumnFilters(); }}>
            Clear filters
          </Button>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {toolbar}
          <div className="relative">
            <Button variant="secondary" size="sm" icon={<Columns3 className="size-4" />} aria-expanded={showCols} onClick={() => setShowCols((v) => !v)}>Columns</Button>
            {showCols && (
              <div className="absolute right-0 z-20 mt-2 w-56 rounded-2xl border border-ink/15 bg-white p-2 shadow-xl" onMouseLeave={() => setShowCols(false)}>
                {table.getAllLeafColumns().filter((c) => c.id !== "_select" && c.getCanHide()).map((c) => (
                  <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-paper">
                    <input type="checkbox" className="size-4 accent-blue" checked={c.getIsVisible()} onChange={(e) => c.toggleVisibility(e.target.checked)} />
                    {typeof c.columnDef.header === "string" ? c.columnDef.header : c.id}
                  </label>
                ))}
              </div>
            )}
          </div>
          {exportName && <Button variant="secondary" size="sm" icon={<Download className="size-4" />} onClick={() => exportCsv(false)}>Export CSV</Button>}
        </div>
      </div>

      {selectable && selected.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border-2 border-ink bg-yellow px-4 py-2.5 text-sm shadow-[var(--shadow-hard-sm)]" role="region" aria-label="Bulk actions">
          <strong className="tabular-nums">{selected.length} selected</strong>
          <span className="mx-1 h-4 w-px bg-ink/30" />
          {bulkActions?.(selected, () => table.resetRowSelection())}
          {exportName && <Button variant="secondary" size="xs" onClick={() => exportCsv(true)}>Export selected</Button>}
          <Button variant="ghost" size="xs" className="ml-auto" onClick={() => table.resetRowSelection()}>Clear selection</Button>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-ink/10 bg-white">
        <table className="w-full min-w-[640px] border-collapse text-left text-sm">
          <caption className="sr-only">{label}</caption>
          <thead className="sticky top-0 z-[1] bg-paper/95 backdrop-blur">
            {table.getHeaderGroups().map((g) => (
              <tr key={g.id} className="border-b border-ink/10">
                {g.headers.map((h) => {
                  const sorted = h.column.getIsSorted();
                  const can = h.column.getCanSort();
                  return (
                    <th key={h.id} scope="col" aria-sort={sorted ? (sorted === "asc" ? "ascending" : "descending") : undefined} className={cn("px-3 py-2.5 text-xs font-bold tracking-wide text-ink/60 uppercase", h.column.id === "_select" && "w-10")}>
                      {h.isPlaceholder ? null : can ? (
                        <button onClick={h.column.getToggleSortingHandler()} className="-mx-1 inline-flex items-center gap-1 rounded px-1 hover:text-ink">
                          <table.FlexRender header={h} />
                          {sorted === "asc" ? <ArrowUp className="size-3" /> : sorted === "desc" ? <ArrowDown className="size-3" /> : <ArrowUpDown className="size-3 opacity-40" />}
                        </button>
                      ) : (
                        <table.FlexRender header={h} />
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.id}
                onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                className={cn("border-b border-ink/5 last:border-0", row.getIsSelected() ? "bg-yellow/20" : "hover:bg-paper", onRowClick && "cursor-pointer")}
              >
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="px-3 py-2.5 align-middle">
                    <table.FlexRender cell={cell} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <div className="p-4">
            {empty ?? (
              <EmptyState title={data.length ? "No matches" : "Nothing here yet"} action={activeFilters > 0 && <Button variant="secondary" size="sm" onClick={() => { table.setGlobalFilter(""); table.resetColumnFilters(); }}>Clear filters</Button>}>
                {data.length ? "No rows match the current search and filters." : "Records will appear here."}
              </EmptyState>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-ink/65">
        <p aria-live="polite">
          {filtered.length === 0 ? "0 results" : `${pageIndex * size + 1}–${Math.min((pageIndex + 1) * size, filtered.length)} of ${filtered.length}`}
          {filtered.length !== data.length && <span className="text-ink/45"> (filtered from {data.length})</span>}
        </p>
        <div className="flex items-center gap-2">
          <select aria-label="Rows per page" className={cn(inputCls.replace("w-full", ""), "w-auto py-1.5")} value={size} onChange={(e) => table.setPageSize(Number(e.target.value))}>
            {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n} / page</option>)}
          </select>
          <Button variant="secondary" size="sm" aria-label="Previous page" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}><ChevronLeft className="size-4" /></Button>
          <span className="tabular-nums">{pageIndex + 1} / {Math.max(1, table.getPageCount())}</span>
          <Button variant="secondary" size="sm" aria-label="Next page" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}><ChevronRight className="size-4" /></Button>
        </div>
      </div>
    </div>
  );
}
