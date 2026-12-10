"use client";

import { useRef, useState } from "react";
import { motion, useAnimationFrame, useInView, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform, useVelocity } from "motion/react";
import { Pause, Play } from "lucide-react";
import { Star, Triangle } from "@/components/illustrations/doodles";
import { cn } from "@/lib/accent";

const WORDS = ["HACK", "BUILD", "INNOVATE", "COMPETE", "RESEARCH", "CONNECT", "CELEBRATE"];
const wrap = (min: number, max: number, v: number) => ((((v - min) % (max - min)) + (max - min)) % (max - min)) + min;

function Row({ dir, paused, className, sep }: { dir: 1 | -1; paused: boolean; className: string; sep: React.ReactNode }) {
  const base = useMotionValue(0);
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref);
  const { scrollY } = useScroll();
  const vel = useSpring(useVelocity(scrollY), { damping: 50, stiffness: 400 });
  const boost = useTransform(vel, [-2000, 0, 2000], [-4, 0, 4], { clamp: false });
  const x = useTransform(base, (v) => `${wrap(-50, 0, v)}%`);
  const direction = useRef(dir);

  useAnimationFrame((_, delta) => {
    if (paused || !visible) return;
    const b = boost.get();
    if (b < 0) direction.current = (-dir as 1 | -1);
    else if (b > 0) direction.current = dir;
    base.set(base.get() - direction.current * 1.6 * (delta / 1000) * (1 + Math.abs(b)));
  });

  const seq = (k: string) =>
    WORDS.map((w) => (
      <span key={k + w} className="flex shrink-0 items-center gap-[0.35em] pr-[0.35em]">
        <span>{w}.</span>
        {sep}
      </span>
    ));

  return (
    <div ref={ref} className={cn("overflow-hidden border-y-[3px] border-ink py-3 md:py-4", className)}>
      <motion.div style={{ x }} className="font-display flex w-max text-[clamp(2.2rem,7vw,6rem)] leading-none font-bold whitespace-nowrap">
        <div className="flex">{seq("a")}</div>
        <div className="flex" aria-hidden>{seq("b")}</div>
      </motion.div>
    </div>
  );
}

export function Marquee() {
  const reduce = useReducedMotion();
  const [userPaused, setUserPaused] = useState(false);
  const [hover, setHover] = useState(false);
  const paused = !!reduce || userPaused || hover;
  return (
    <section aria-label="SWE-DAY themes" className="relative z-10 -my-6 overflow-x-clip py-10" onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)}>
      <p className="sr-only">{WORDS.join(". ")}.</p>
      <div aria-hidden>
        <Row dir={1} paused={paused} className="-rotate-2 scale-105 bg-yellow text-ink" sep={<Star className="size-[0.6em]" fill2="#3C73BE" />} />
        <Row dir={-1} paused={paused} className="-mt-4 rotate-[1.5deg] scale-105 bg-ink text-paper [&_span]:text-outline [&_span]:[--stroke:#FAFAF5]" sep={<Triangle className="size-[0.5em]" fill2="#B9F568" />} />
      </div>
      <button
        type="button"
        onClick={() => setUserPaused((p) => !p)}
        className="absolute right-4 bottom-1 z-10 grid size-9 place-items-center rounded-full border-2 border-ink bg-paper"
        aria-label={userPaused ? "Play marquee animation" : "Pause marquee animation"}
        aria-pressed={userPaused}
      >
        {userPaused ? <Play className="size-4" /> : <Pause className="size-4" />}
      </button>
    </section>
  );
}
