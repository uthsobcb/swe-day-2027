"use client";

import { useState } from "react";
import { AlertTriangle, MapPin, Star } from "lucide-react";
import type { ScheduleActivity } from "@/types/platform";
import { api } from "@/services";
import { useAction, useServiceQuery, useSession } from "@/hooks/use-service";
import { Async, EmptyState, Notice, PageHeader, Tabs } from "@/components/ui/app-kit";
import { fmtTime, scheduleCategories, unscheduledNote, venueName } from "@/config/schedule";
import { accentStyle, cn, fmtEventDate } from "@/lib/accent";
import { event } from "@/config/event";
import { timeConflicts, toMinutes } from "@/lib/platform-utils";

type ViewId = "mine" | "all";

export default function SchedulePage() {
  const { user, participant } = useSession();
  const uid = user?.id ?? "";
  const pid = participant?.id ?? "";
  const [view, setView] = useState<ViewId>("mine");
  const data = useServiceQuery(async () => {
    const [acts, favs, segs] = await Promise.all([api.getSchedule(), api.getFavorites(uid), api.getParticipantSegments(pid)]);
    return { acts: [...acts].sort((a, b) => toMinutes(a.start) - toMinutes(b.start) || a.title.localeCompare(b.title)), favs, mySlugs: segs.map((s) => s.slug) };
  }, [uid, pid]);
  const { run } = useAction();

  return (
    <>
      <PageHeader eyebrow="Schedule" title={`Your day, ${event.date ? fmtEventDate(event.date, { day: "numeric", month: "long" }) : "event day"}`} description="Star activities to build your personal timeline. We'll flag overlaps; you decide what to attend." />
      <Notice tone="warning" title="Tentative schedule" className="mb-5">Times and venues are preliminary and may change. Changes will be announced in your notifications.</Notice>
      <Async q={data}>
        {({ acts, favs, mySlugs }) => {
          const fav = new Set(favs);
          const mine = acts.filter((a) => fav.has(a.id) || a.segments?.some((s) => mySlugs.includes(s)));
          const conflicts = timeConflicts(mine);
          const clashing = new Set(conflicts.flat().map((a) => a.id));
          const list = view === "mine" ? mine : acts;
          const showBug = mySlugs.includes("bug-hunting") || view === "all";
          return (
            <>
              <Tabs label="Schedule views" value={view} onChange={setView} tabs={[{ id: "mine", label: "My day", count: mine.length }, { id: "all", label: "Full schedule", count: acts.length }]} className="mb-5" />
              {view === "mine" && conflicts.length > 0 && (
                <Notice tone="danger" title={`${conflicts.length} overlap${conflicts.length === 1 ? "" : "s"} in your day`} className="mb-5">
                  <ul className="mt-1 list-disc pl-5">
                    {conflicts.slice(0, 6).map(([a, b]) => <li key={a.id + b.id}>{a.title} ({fmtTime(a.start)}–{fmtTime(a.end)}) overlaps {b.title} ({fmtTime(b.start)}–{fmtTime(b.end)})</li>)}
                  </ul>
                  <p className="mt-1">Many activities run in parallel. Pick what matters most; nothing is removed automatically.</p>
                </Notice>
              )}
              {list.length === 0 ? (
                <EmptyState title="Your day is empty" action={<button className="font-semibold text-blue underline" onClick={() => setView("all")}>Browse the full schedule</button>}>Star activities or register for segments to fill your timeline.</EmptyState>
              ) : (
                <ol className="relative space-y-3 border-l-2 border-ink/15 pl-5 sm:ml-20">
                  {list.map((a) => (
                    <Item key={a.id} a={a} starred={fav.has(a.id)} registered={!!a.segments?.some((s) => mySlugs.includes(s))} clash={view === "mine" && clashing.has(a.id)} onStar={() => run("fav", () => api.toggleFavorite(uid, a.id))} />
                  ))}
                </ol>
              )}
              {showBug && <p className="mt-6 rounded-2xl border border-dashed border-ink/25 px-4 py-3 text-sm text-ink/65">{unscheduledNote}</p>}
            </>
          );
        }}
      </Async>
    </>
  );
}

function Item({ a, starred, registered, clash, onStar }: { a: ScheduleActivity; starred: boolean; registered: boolean; clash: boolean; onStar: () => void }) {
  const cat = scheduleCategories.find((c) => c.id === a.category);
  return (
    <li className="relative">
      <span aria-hidden className="absolute top-5 -left-[27px] size-3 rounded-full border-2 border-ink" style={cat ? accentStyle(cat.accent) : undefined} />
      <span className="mb-1 block font-mono text-xs font-semibold text-ink/60 sm:absolute sm:top-4 sm:-left-[108px] sm:w-20 sm:text-right">{fmtTime(a.start)}<span className="sm:block"> – {fmtTime(a.end)}</span></span>
      <div className={cn("flex items-start gap-3 rounded-2xl border bg-white p-4", clash ? "border-coral" : "border-ink/10")}>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {cat && <span className="rounded-full border border-ink/15 px-2 py-0.5 text-[11px] font-bold" style={accentStyle(cat.accent)}>{cat.label}</span>}
            {registered && <span className="rounded-full bg-ink px-2 py-0.5 text-[11px] font-bold text-paper">Your segment</span>}
            {clash && <span className="flex items-center gap-1 text-xs font-semibold text-[#b3261e]"><AlertTriangle className="size-3.5" aria-hidden /> Overlap</span>}
          </div>
          <p className="mt-1.5 font-semibold">{a.title}</p>
          <p className="mt-0.5 flex items-center gap-1 text-sm text-ink/60"><MapPin className="size-3.5" aria-hidden /> {a.venues.map(venueName).join(" · ")}</p>
        </div>
        <button onClick={onStar} aria-pressed={starred} aria-label={`${starred ? "Remove" : "Add"} ${a.title} ${starred ? "from" : "to"} my day`} className="rounded-full p-2 hover:bg-ink/5">
          <Star className={cn("size-5", starred ? "fill-yellow text-ink" : "text-ink/35")} />
        </button>
      </div>
    </li>
  );
}
