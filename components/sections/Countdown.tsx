"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { event } from "@/config/event";
import { CapsuleLink } from "@/components/ui/primitives";
import { fmtEventDate } from "@/lib/accent";
import { Ring, Sparkle } from "@/components/illustrations/doodles";

/** Time left until the configured date. event.date carries its +06:00 (Asia/Dhaka) offset, so this is timezone-correct anywhere. */
export function timeLeft(target: string, now = Date.now()) {
  const ms = Math.max(0, new Date(target).getTime() - now);
  const s = Math.floor(ms / 1000);
  return { days: Math.floor(s / 86400), hours: Math.floor(s / 3600) % 24, minutes: Math.floor(s / 60) % 60, seconds: s % 60 };
}

function Flap({ ch }: { ch: string }) {
  return (
    <span className="relative inline-grid h-[1.15em] w-[0.72em] place-items-center overflow-hidden rounded-[0.12em] border-[3px] border-ink bg-ink text-yellow">
      <span aria-hidden className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 bg-navy" />
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={ch} initial={{ rotateX: -90, y: "-40%" }} animate={{ rotateX: 0, y: 0 }} exit={{ rotateX: 90, y: "40%", opacity: 0 }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}>
          {ch}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export function Countdown() {
  const [t, setT] = useState<ReturnType<typeof timeLeft> | null>(null);
  useEffect(() => {
    if (!event.date) return;
    const tick = () => setT(timeLeft(event.date!));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <section id="countdown" aria-labelledby="countdown-title" className="grain relative overflow-hidden bg-blue px-4 py-24 text-paper md:px-8 md:py-32">
      <Ring className="absolute -top-10 -left-10 w-56 animate-spin-slow opacity-60" fill2="none" stroke="#FAFAF5" />
      <Sparkle className="absolute right-[8%] bottom-[12%] w-16 animate-float" />
      <div className="relative mx-auto max-w-[1400px] text-center">
        <p className="mono-label">{event.date ? `Counting down to ${fmtEventDate(event.date)} · 8:00 AM Dhaka time` : "Countdown"}</p>
        {event.date ? (
          <>
            <h2 id="countdown-title" className="sr-only">Time until SWE-DAY 2027</h2>
            <div className="font-display mt-8 flex flex-wrap items-start justify-center gap-x-3 gap-y-6 text-[clamp(3rem,10vw,8.5rem)] leading-none font-bold" role="timer" aria-live="off">
              {(Object.entries(t ?? { days: -1, hours: -1, minutes: -1, seconds: -1 }) as [string, number][]).map(([k, v], i) => (
                <div key={k} className="flex items-start gap-3">
                  {i > 0 && <span className="text-yellow">:</span>}
                  <div className="flex flex-col items-center">
                    <span className="flex gap-1">
                      {(v < 0 ? "--" : String(v).padStart(2, "0")).split("").map((c, j) => <Flap key={j} ch={c} />)}
                    </span>
                    <span className="mono-label mt-3">{k}</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <h2 id="countdown-title" className="font-display mt-8 text-[clamp(3rem,10vw,9rem)] leading-[0.85] font-bold">
            THE <span className="text-yellow">COUNTDOWN</span>
            <br /> BEGINS SOON.
            <span aria-hidden className="mt-8 flex justify-center gap-1 text-[0.5em]">
              {"DD:HH:MM:SS".split("").map((c, i) => (c === ":" ? <span key={i} className="px-1 text-yellow">:</span> : <Flap key={i} ch="-" />))}
            </span>
          </h2>
        )}
        <div className="mt-12 flex justify-center">
          <CapsuleLink href="/register" size="xl">Save your spot</CapsuleLink>
        </div>
      </div>
    </section>
  );
}
