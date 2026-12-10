"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useScroll, useSpring } from "motion/react";
import { ChevronDown, Clock, MapPin } from "lucide-react";
import { fmtTime, schedule, scheduleCategories, toMin, unscheduledNote, venueName, venues } from "@/config/schedule";
import { getSegment } from "@/config/segments";
import { accentFg, accentHex, cn } from "@/lib/accent";
import { Announce, Marker } from "@/components/ui/primitives";
import { MaskText } from "@/components/animations/motion-kit";
import type { ScheduleCategory, ScheduleEntry, VenueId } from "@/types";

const catAccent = (c: ScheduleCategory) => scheduleCategories.find((x) => x.id === c)!.accent;
const DAY_START = toMin("08:00");
const DAY_END = toMin("19:00");
const PX = 1.7; // px per minute in track view

/** Greedy lane packing so overlapping entries in one venue sit side by side. */
export function packLanes(entries: ScheduleEntry[]) {
  const lanes: number[] = [];
  const out = [...entries]
    .sort((a, b) => toMin(a.start) - toMin(b.start) || toMin(b.end) - toMin(a.end))
    .map((e) => {
      let lane = lanes.findIndex((end) => end <= toMin(e.start));
      if (lane === -1) lane = lanes.push(0) - 1;
      lanes[lane] = toMin(e.end);
      return { e, lane };
    });
  return { items: out, count: Math.max(1, lanes.length) };
}

function EntryCard({ e, compact }: { e: ScheduleEntry; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const a = catAccent(e.category);
  const id = `sched-${e.id}`;
  const mins = toMin(e.end) - toMin(e.start);
  return (
    <div
      style={{ background: accentHex[a], color: accentFg[a] }}
      className={cn("rounded-2xl border-[2.5px] border-ink text-left transition-shadow hover:shadow-hard-sm", compact ? "p-2.5" : "h-full p-4", compact && (open ? "relative z-20 min-h-full shadow-hard" : "h-full overflow-hidden"))}
    >
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex w-full items-start justify-between gap-2 text-left">
        <span>
          <span className="mono-label block opacity-75">
            {fmtTime(e.start)} – {fmtTime(e.end)}
          </span>
          <span className={cn("font-display block leading-tight font-bold", compact ? "text-sm" : "text-lg")}>{e.title}</span>
        </span>
        <ChevronDown className={cn("mt-1 size-4 shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div id={id} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="space-y-1.5 pt-3 text-sm">
              <p className="flex items-center gap-1.5"><MapPin className="size-4" aria-hidden />{e.venues.map(venueName).join(" & ")}</p>
              <p className="flex items-center gap-1.5"><Clock className="size-4" aria-hidden />{mins >= 60 ? `${mins / 60} hr` : `${mins} min`} · Tentative</p>
              {e.segments && (
                <p className="flex flex-wrap gap-1.5 pt-1">
                  {e.segments.map((s) => (
                    <Link key={s} href={`/segments/${s}`} className="mono-label rounded-full border-2 border-current px-2 py-0.5 hover:bg-ink hover:text-paper">
                      {getSegment(s)?.short}
                    </Link>
                  ))}
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function Schedule({ headingLevel = 2 }: { headingLevel?: 1 | 2 }) {
  const [cats, setCats] = useState<ScheduleCategory[]>([]);
  const [venue, setVenue] = useState<VenueId | "all">("all");
  const [view, setView] = useState<"timeline" | "tracks">("timeline");
  const lineRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: lineRef, offset: ["start 70%", "end 60%"] });
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 30 });
  const H = headingLevel === 1 ? "h1" : "h2";

  const filtered = useMemo(
    () => schedule.filter((e) => (cats.length === 0 || cats.includes(e.category)) && (venue === "all" || e.venues.includes(venue))),
    [cats, venue],
  );
  const groups = useMemo(() => {
    const m = new Map<string, ScheduleEntry[]>();
    [...filtered].sort((a, b) => toMin(a.start) - toMin(b.start)).forEach((e) => m.set(e.start, [...(m.get(e.start) ?? []), e]));
    return [...m.entries()];
  }, [filtered]);

  const toggle = (c: ScheduleCategory) => setCats((cs) => (cs.includes(c) ? cs.filter((x) => x !== c) : [...cs, c]));

  return (
    <section id="schedule" aria-labelledby="schedule-title" className="relative bg-paper px-4 py-24 md:px-8 md:py-32">
      <div className="mx-auto max-w-[1400px]">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <Marker n="04" className="text-blue">Festival timetable</Marker>
            <H id="schedule-title" className="font-display mt-6 text-[length:var(--text-huge)] leading-[0.88] font-bold">
              <MaskText text="ONE DAY." />
              <MaskText text="NONSTOP EXPERIENCES." className="text-blue" delay={0.1} />
            </H>
          </div>
          <div className="flex flex-col items-start gap-2">
            <Announce className="bg-yellow text-ink">Tentative schedule · subject to change</Announce>
            <p className="mono-label text-ink/60">{unscheduledNote}</p>
          </div>
        </div>

        {/* Controls */}
        <div className="mt-10 flex flex-col gap-4 rounded-[1.75rem] border-[3px] border-ink bg-ice p-4 lg:flex-row lg:items-center lg:justify-between">
          <div role="group" aria-label="Filter by activity type" className="flex flex-wrap gap-2">
            {scheduleCategories.map((c) => {
              const on = cats.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(c.id)}
                  style={on ? { background: accentHex[c.accent], color: accentFg[c.accent] } : undefined}
                  className={cn("flex items-center gap-2 rounded-full border-2 border-ink px-3 py-1.5 text-sm font-semibold", !on && "bg-paper")}
                >
                  <span className="size-3 rounded-full border-2 border-ink" style={{ background: accentHex[c.accent] }} aria-hidden />
                  {c.label}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="mono-label" htmlFor="venue-filter">Venue</label>
            <select
              id="venue-filter"
              value={venue}
              onChange={(e) => setVenue(e.target.value as VenueId | "all")}
              className="h-10 rounded-full border-2 border-ink bg-paper px-3 text-sm font-semibold"
            >
              <option value="all">All venues</option>
              {venues.map((v) => (
                <option key={v.id} value={v.id}>{v.name}</option>
              ))}
            </select>
            <div role="group" aria-label="Schedule view" className="hidden rounded-full border-2 border-ink bg-paper p-1 lg:flex">
              {(["timeline", "tracks"] as const).map((v) => (
                <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={cn("rounded-full px-3 py-1 text-sm font-bold capitalize", view === v && "bg-ink text-paper")}>
                  {v === "tracks" ? "Parallel tracks" : "Timeline"}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filtered.length === 0 && <p className="mt-10 text-lg">Nothing matches those filters. Try clearing one.</p>}

        {/* Timeline view (always on mobile) */}
        <div ref={lineRef} className={cn("relative mt-12", view === "tracks" && "lg:hidden")}>
          <div aria-hidden className="absolute top-0 bottom-0 left-[5.5rem] w-1 rounded-full bg-ink/10 md:left-[8.5rem]">
            <motion.div style={{ scaleY: progress }} className="h-full origin-top rounded-full bg-blue" />
          </div>
          <ol className="space-y-8">
            {groups.map(([start, entries]) => (
              <motion.li
                key={start}
                initial={{ opacity: 0, x: -20 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true, margin: "0px 0px -10% 0px" }}
                transition={{ duration: 0.5 }}
                className="grid grid-cols-[5rem_1fr] gap-6 md:grid-cols-[8rem_1fr] md:gap-10"
              >
                <div className="relative pt-3 text-right">
                  <span className="font-display text-xl font-bold md:text-3xl">{fmtTime(start).replace(" ", " ")}</span>
                  <span aria-hidden className="absolute top-5 -right-[1.05rem] size-4 rounded-full border-[3px] border-ink bg-yellow md:-right-[1.55rem]" />
                </div>
                <div>
                  {entries.length > 1 && <p className="mono-label mb-2 text-ink/60">{entries.length} parallel activities</p>}
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {entries.map((e) => (
                      <EntryCard key={e.id} e={e} />
                    ))}
                  </div>
                </div>
              </motion.li>
            ))}
          </ol>
        </div>

        {/* Parallel tracks view (desktop) */}
        {view === "tracks" && filtered.length > 0 && (
          <div className="mt-12 hidden overflow-x-auto rounded-[1.75rem] border-[3px] border-ink lg:block">
            <div className="grid min-w-[1100px]" style={{ gridTemplateColumns: `4.5rem repeat(${venue === "all" ? venues.length : 1}, 1fr)` }}>
              <div className="sticky top-0 border-b-[3px] border-ink bg-ink" />
              {venues.filter((v) => venue === "all" || v.id === venue).map((v) => (
                <div key={v.id} className="mono-label border-b-[3px] border-l-2 border-ink bg-ink px-3 py-3 text-paper">{v.name}</div>
              ))}
              <div className="relative" style={{ height: (DAY_END - DAY_START) * PX }}>
                {Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, i) => (
                  <span key={i} className="mono-label absolute right-2 -translate-y-1/2 text-ink/60" style={{ top: i * 60 * PX }}>
                    {fmtTime(`${8 + i}:00`).replace(":00", "")}
                  </span>
                ))}
              </div>
              {venues.filter((v) => venue === "all" || v.id === venue).map((v) => {
                const { items, count } = packLanes(filtered.filter((e) => e.venues.includes(v.id)));
                return (
                  <div key={v.id} className="relative border-l-2 border-ink/20 bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_calc(var(--h)-1px),rgb(21_21_21/0.08)_calc(var(--h)-1px),rgb(21_21_21/0.08)_var(--h))]" style={{ height: (DAY_END - DAY_START) * PX, "--h": `${60 * PX}px` } as React.CSSProperties}>
                    {items.map(({ e, lane }) => (
                      <div
                        key={e.id}
                        className="absolute px-0.5 py-0.5"
                        style={{ top: (toMin(e.start) - DAY_START) * PX, height: (toMin(e.end) - toMin(e.start)) * PX, left: `${(lane / count) * 100}%`, width: `${100 / count}%` }}
                      >
                        <EntryCard e={e} compact />
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
