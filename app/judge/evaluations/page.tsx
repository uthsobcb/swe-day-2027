"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Async, EmptyState, PageHeader, SearchInput, StatusPill, inputCls } from "@/components/ui/app-kit";
import { evalLabel, evalState, useAssigned, type EvalState } from "@/features/judging/useAssigned";
import { fmtDateTime } from "@/lib/platform-utils";

export default function JudgeEvaluations() {
  const q = useAssigned();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<EvalState | "">("");
  const [seg, setSeg] = useState("");
  return (
    <>
      <PageHeader eyebrow="Judge portal" title="My evaluations" />
      <Async q={q} empty={(a) => !a.length && <EmptyState title="No assignments yet">Assigned submissions appear here.</EmptyState>}>
        {(items) => {
          const segs = [...new Map(items.map((i) => [i.segmentSlug, i.segment.short])).entries()];
          const shown = items.filter((i) => (!status || evalState(i.evaluation) === status) && (!seg || i.segmentSlug === seg) && (i.title + i.ref).toLowerCase().includes(search.toLowerCase()));
          return (
            <>
              <div className="mb-4 flex flex-wrap gap-2">
                <SearchInput value={search} onChange={setSearch} placeholder="Search title or ref…" className="w-full sm:w-72" />
                <select aria-label="Filter by status" className={inputCls + " w-auto"} value={status} onChange={(e) => setStatus(e.target.value as EvalState | "")}>
                  <option value="">All statuses</option>{(Object.keys(evalLabel) as EvalState[]).map((k) => <option key={k} value={k}>{evalLabel[k]}</option>)}
                </select>
                <select aria-label="Filter by segment" className={inputCls + " w-auto"} value={seg} onChange={(e) => setSeg(e.target.value)}>
                  <option value="">All segments</option>{segs.map(([s, n]) => <option key={s} value={s}>{n}</option>)}
                </select>
              </div>
              {shown.length === 0 ? <EmptyState title="No matches">Try a different filter.</EmptyState> : (
                <ul className="divide-y divide-ink/5 overflow-hidden rounded-2xl border border-ink/10 bg-white">
                  {shown.map((s) => {
                    const st = evalState(s.evaluation);
                    return (
                      <li key={s.id}>
                        <Link href={`/judge/evaluations/${s.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-paper">
                          <span className="min-w-0 flex-1"><span className="block font-semibold">{s.title}</span><span className="block text-xs text-ink/55">{s.segment.short} · <span className="font-mono">{s.ref}</span> · {s.evaluation ? `updated ${fmtDateTime(s.evaluation.updatedAt)}` : "not opened"}</span></span>
                          <StatusPill status={st === "draft" ? "pending" : st} label={evalLabel[st]} />
                          <ArrowRight className="size-4 text-ink/40" aria-hidden />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          );
        }}
      </Async>
    </>
  );
}
