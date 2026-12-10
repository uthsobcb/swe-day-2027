"use client";

import { useState } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import { bentoOrder, categories, segments } from "@/config/segments";
import type { SegmentCategory } from "@/types";
import { SegmentCard, segmentSpan } from "@/components/segments/SegmentCard";
import { MaskText } from "@/components/animations/motion-kit";
import { Marker } from "@/components/ui/primitives";
import { HandArrow, Sparkle } from "@/components/illustrations/doodles";
import { cn } from "@/lib/accent";

export function Segments({ headingLevel = 2 }: { headingLevel?: 1 | 2 }) {
  const [cat, setCat] = useState<SegmentCategory | "all">("all");
  const reduce = useReducedMotion();
  const list = bentoOrder.map((slug) => segments.find((s) => s.slug === slug)!).filter((s) => cat === "all" || s.category === cat);
  const H = headingLevel === 1 ? "h1" : "h2";

  return (
    <section id="segments" aria-labelledby="segments-title" className="relative bg-ice px-4 py-24 md:px-8 md:py-32">
      <div className="mx-auto max-w-[1400px]">
        <div className="grid items-end gap-8 lg:grid-cols-[1fr_auto]">
          <div>
            <Marker n="02" className="text-blue">Event segments</Marker>
            <H id="segments-title" className="font-display mt-6 text-[length:var(--text-giant)] leading-[0.85] font-bold">
              <MaskText text="FIND YOUR" />
              <span className="flex items-center gap-4">
                <MaskText text="ARENA." className="text-blue" delay={0.12} />
                <Sparkle className="w-[0.5em] animate-spin-slow" />
              </span>
            </H>
          </div>
          <div className="relative max-w-sm pb-2">
            <HandArrow className="absolute -top-16 -left-20 hidden w-24 rotate-[200deg] lg:block" />
            <p className="text-lg">Whatever your passion, there&apos;s a place for you at SWE-DAY. Twelve segments. Code, research, careers, sport and stage.</p>
          </div>
        </div>

        {/* Filters */}
        <LayoutGroup id="seg-filter">
          <div role="group" aria-label="Filter segments by category" className="mt-10 flex flex-wrap gap-2">
            {categories.map((c) => {
              const on = c.id === cat;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setCat(c.id)}
                  className={cn("relative rounded-full border-[2.5px] border-ink px-4 py-2 text-sm font-bold transition-colors", on ? "text-paper" : "bg-paper hover:bg-yellow")}
                >
                  {on && <motion.span layoutId="seg-pill" className="absolute inset-0 -z-0 rounded-full bg-ink" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
                  <span className="relative">{c.label}</span>
                </button>
              );
            })}
          </div>
        </LayoutGroup>
        <p className="sr-only" aria-live="polite">
          Showing {list.length} segments
        </p>

        <motion.ul layout={!reduce} className="mt-8 grid grid-flow-dense auto-rows-[minmax(16rem,auto)] grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <AnimatePresence mode="popLayout" initial={false}>
            {list.map((s) => (
              <motion.li
                key={s.slug}
                layout={!reduce}
                className={segmentSpan[s.size]}
                initial={{ opacity: 0, scale: 0.9, rotate: -2 }}
                animate={{ opacity: 1, scale: 1, rotate: 0 }}
                exit={{ opacity: 0, scale: 0.85, rotate: 2 }}
                transition={{ type: "spring", stiffness: 260, damping: 26 }}
              >
                <motion.div
                  className="h-full"
                  initial={reduce ? false : { y: 60, opacity: 0 }}
                  whileInView={{ y: 0, opacity: 1 }}
                  viewport={{ once: true, margin: "0px 0px -10% 0px" }}
                  transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1], delay: (list.indexOf(s) % 4) * 0.08 }}
                >
                  <SegmentCard s={s} index={bentoOrder.indexOf(s.slug)} />
                </motion.div>
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>
      </div>
    </section>
  );
}
