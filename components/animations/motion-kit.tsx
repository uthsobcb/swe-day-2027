"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { animate, motion, useInView, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import { cn } from "@/lib/accent";

/** Words rise out of a mask, staggered. Used for headings (in-view) and the hero (on mount). */
export function MaskText({
  text,
  className,
  delay = 0,
  stagger = 0.06,
  as: Tag = "span",
  onMount = false,
}: {
  text: string;
  className?: string;
  delay?: number;
  stagger?: number;
  as?: "span" | "h1" | "h2" | "h3" | "p";
  onMount?: boolean;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -10% 0px" });
  const show = onMount || inView;
  const lines = text.split("\n");
  let i = 0;
  return (
    <Tag ref={ref as never} className={className}>
      <span className="sr-only">{text.replace(/\n/g, " ")}</span>
      {lines.map((line, li) => (
        <span key={li} className="block" aria-hidden>
          {line.split(" ").map((w, wi) => {
            const idx = i++;
            return (
              <Fragment key={wi}>
                <span className="inline-block overflow-hidden pb-[0.08em] align-bottom">
                  <motion.span
                    className="inline-block"
                    initial={reduce ? false : { y: "110%", rotate: 4 }}
                    animate={show ? { y: "0%", rotate: 0 } : undefined}
                    transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1], delay: delay + idx * stagger }}
                  >
                    {w}
                  </motion.span>
                </span>
                {wi < line.split(" ").length - 1 && " "}
              </Fragment>
            );
          })}
        </span>
      ))}
    </Tag>
  );
}

/** Number counts up when scrolled into view. */
export function CountUp({ to, className }: { to: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!inView || reduce) return;
    const c = animate(0, to, { duration: 1.8, ease: [0.16, 1, 0.3, 1], onUpdate: (x) => setV(Math.round(x)) });
    return () => c.stop();
  }, [inView, to, reduce]);
  return (
    <span ref={ref} className={cn("tabular-nums", className)}>
      {(reduce ? to : v).toLocaleString("en-US")}
    </span>
  );
}

/** Pulls children toward the pointer. Only on fine pointers; no-op for touch and reduced motion. */
export function Magnetic({ children, strength = 0.35, className }: { children: React.ReactNode; strength?: number; className?: string }) {
  const x = useSpring(useMotionValue(0), { stiffness: 200, damping: 15, mass: 0.4 });
  const y = useSpring(useMotionValue(0), { stiffness: 200, damping: 15, mass: 0.4 });
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={cn("inline-block", className)}
      style={{ x, y }}
      onPointerMove={(e) => {
        if (reduce || e.pointerType !== "mouse") return;
        const r = e.currentTarget.getBoundingClientRect();
        x.set((e.clientX - r.left - r.width / 2) * strength);
        y.set((e.clientY - r.top - r.height / 2) * strength);
      }}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
    >
      {children}
    </motion.div>
  );
}

/** Clip-path wipe reveal for blocks (distinct from the word mask). */
export function Wipe({ children, className, from = "bottom", delay = 0 }: { children: React.ReactNode; className?: string; from?: "bottom" | "left" | "right"; delay?: number }) {
  const reduce = useReducedMotion();
  const start = { bottom: "inset(100% 0 0 0)", left: "inset(0 100% 0 0)", right: "inset(0 0 0 100%)" }[from];
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { clipPath: start }}
      whileInView={{ clipPath: "inset(0 0 0 0)" }}
      viewport={{ once: true, margin: "0px 0px -15% 0px" }}
      transition={{ duration: 1, ease: [0.7, 0, 0.2, 1], delay }}
    >
      {children}
    </motion.div>
  );
}
