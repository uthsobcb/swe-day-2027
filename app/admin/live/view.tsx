"use client";

import { useEffect, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Maximize2, Minimize2, Radio, RefreshCw } from "lucide-react";
import { api } from "@/services";
import { useServiceQuery, useSession } from "@/hooks/use-service";
import { Button, ErrorState, PermissionDenied, Skeleton } from "@/components/ui/app-kit";
import { checkpoints, EVENT_DAY } from "@/config/demo";
import { venueName } from "@/config/schedule";
import { cn, fmtEventDate } from "@/lib/accent";
import { event } from "@/config/event";
import { fmtTimeOnly, timeAgo, toMinutes } from "@/lib/platform-utils";

const dhakaDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
const dhakaMinutes = () => {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date()).split(":").map(Number);
  return h * 60 + m;
};

export function LiveView() {
  const { can, user } = useSession();
  const root = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const [tick, setTick] = useState(0);
  const analytics = useServiceQuery(() => api.getAdminAnalytics(), [tick]);
  const feed = useServiceQuery(() => api.listCheckIns(), [tick]);
  const sched = useServiceQuery(() => api.getSchedule(), []);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 10_000);
    const onFs = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => { clearInterval(id); document.removeEventListener("fullscreenchange", onFs); };
  }, []);

  if (user && !can("tickets.verify") && user.role !== "super_admin") return <PermissionDenied />;

  const toggleFs = () => (document.fullscreenElement ? document.exitFullscreen() : root.current?.requestFullscreen?.())?.catch?.(() => undefined);
  const a = analytics.data;
  const checks = feed.data ?? [];
  const per = Object.fromEntries(checkpoints.map((c) => [c.id, new Set(checks.filter((x) => x.checkpoint === c.id).map((x) => x.participantId)).size]));
  const eventDay = dhakaDay() === EVENT_DAY;
  const now = dhakaMinutes();
  const items = [...(sched.data ?? [])].sort((x, y) => x.start.localeCompare(y.start));
  const current = eventDay ? items.filter((i) => toMinutes(i.start) <= now && now < toMinutes(i.end)) : [];
  const next = eventDay ? items.filter((i) => toMinutes(i.start) > now).slice(0, 3) : items.slice(0, 4);

  return (
    <div ref={root} className={cn("on-dark -mx-4 -my-6 min-h-[calc(100svh-4rem)] bg-navy px-4 py-6 text-paper sm:-mx-6 sm:px-6 lg:-my-8 lg:py-8", full && "m-0 min-h-svh overflow-y-auto p-8")}>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 font-mono text-xs tracking-widest text-lime uppercase"><Radio className="size-3.5 animate-pulse" aria-hidden /> Live operations</p>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">Command centre</h1>
          <p className="text-sm text-paper/60">Auto-refreshes every 10 seconds · rehearsal data</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" icon={<RefreshCw className="size-4" />} onClick={() => setTick((t) => t + 1)}>Refresh</Button>
          <Button variant="accent" size="sm" icon={full ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />} onClick={toggleFs}>{full ? "Exit fullscreen" : "Fullscreen"}</Button>
        </div>
      </div>

      {analytics.error && !a ? <ErrorState error={analytics.error} onRetry={analytics.reload} /> : !a ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-36 bg-paper/10" />)}</div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4" aria-live="polite">
            <Big label="Checked in" value={a.totals.checkedIn} of={a.totals.confirmed} tone="text-lime" />
            <Big label="Confirmed" value={a.totals.confirmed} />
            <Big label="Lunch served" value={per.lunch} of={a.totals.checkedIn} tone="text-yellow" />
            <Big label="T-shirts given" value={per.tshirt} of={a.totals.checkedIn} tone="text-violet" />
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-3">
            <section className="rounded-3xl border border-paper/15 bg-paper/5 p-5 lg:col-span-2" aria-labelledby="hour-h">
              <h2 id="hour-h" className="font-display text-lg font-bold">Main-entry check-ins by hour</h2>
              <div className="mt-3 h-64" role="img" aria-label={`Check-ins by hour: ${a.checkInsByHour.map((h) => `${h.hour} ${h.count}`).join(", ") || "none yet"}`}>
                <ResponsiveContainer>
                  <BarChart data={a.checkInsByHour} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#ffffff1a" vertical={false} />
                    <XAxis dataKey="hour" tick={{ fill: "#fafaf5aa", fontSize: 12 }} stroke="#ffffff33" />
                    <YAxis tick={{ fill: "#fafaf5aa", fontSize: 12 }} stroke="#ffffff33" allowDecimals={false} />
                    <Tooltip contentStyle={{ background: "#14213D", border: "1px solid #ffffff33", color: "#fafaf5" }} />
                    <Bar dataKey="count" name="Check-ins" fill="#B9F568" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-3xl border border-paper/15 bg-paper/5 p-5" aria-labelledby="cp-h">
              <h2 id="cp-h" className="font-display text-lg font-bold">Checkpoints</h2>
              <ul className="mt-3 space-y-3">
                {checkpoints.map((c) => (
                  <li key={c.id}>
                    <div className="flex justify-between text-sm"><span>{c.label}</span><span className="font-mono tabular-nums">{per[c.id]}</span></div>
                    <div className="mt-1 h-2 rounded-full bg-paper/10"><div className="h-full rounded-full bg-yellow" style={{ width: `${Math.min(100, (per[c.id] / Math.max(1, a.totals.confirmed)) * 100)}%` }} /></div>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-3xl border border-paper/15 bg-paper/5 p-5" aria-labelledby="sched-h">
              <h2 id="sched-h" className="font-display text-lg font-bold">{eventDay ? "Happening now" : `Event day: ${event.date ? fmtEventDate(event.date, { day: "numeric", month: "short", year: "numeric" }) : "to be announced"}`}</h2>
              {eventDay && (current.length ? (
                <ul className="mt-3 space-y-2">{current.map((i) => <li key={i.id} className="rounded-2xl bg-lime px-4 py-3 text-ink"><p className="font-bold">{i.title}</p><p className="text-xs">{i.start}–{i.end} · {i.venues.map(venueName).join(", ")}</p></li>)}</ul>
              ) : <p className="mt-3 text-sm text-paper/60">Nothing scheduled right now.</p>)}
              <h3 className="mt-4 mb-2 text-xs font-bold tracking-widest text-paper/50 uppercase">{eventDay ? "Up next" : "Opening activities (tentative)"}</h3>
              <ul className="space-y-2">{next.map((i) => <li key={i.id} className="rounded-2xl border border-paper/15 px-4 py-2.5"><p className="font-semibold">{i.title}</p><p className="text-xs text-paper/60">{i.start}–{i.end} · {i.venues.map(venueName).join(", ")}</p></li>)}</ul>
            </section>

            <section className="rounded-3xl border border-paper/15 bg-paper/5 p-5 lg:col-span-2" aria-labelledby="feed-h">
              <h2 id="feed-h" className="font-display text-lg font-bold">Recent check-ins</h2>
              <ul className="mt-3 divide-y divide-paper/10">
                {checks.slice(0, 10).map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0 truncate"><span className="font-semibold">{c.name}</span> <span className="text-paper/50">· {checkpoints.find((x) => x.id === c.checkpoint)?.label}</span></span>
                    <span className="shrink-0 font-mono text-xs text-paper/50" >{new Date(c.at) > new Date() ? fmtTimeOnly(c.at) : timeAgo(c.at)}</span>
                  </li>
                ))}
                {!checks.length && <li className="py-4 text-sm text-paper/60">No check-ins yet.</li>}
              </ul>
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function Big({ label, value, of, tone = "text-paper" }: { label: string; value: number; of?: number; tone?: string }) {
  return (
    <div className="rounded-3xl border border-paper/15 bg-paper/5 p-5">
      <p className="text-sm text-paper/60">{label}</p>
      <p className={cn("font-display mt-1 text-5xl font-bold tabular-nums sm:text-6xl", tone)}>{value.toLocaleString()}</p>
      {of ? <p className="mt-1 text-xs text-paper/50">of {of.toLocaleString()} ({Math.round((value / of) * 100)}%)</p> : null}
    </div>
  );
}
