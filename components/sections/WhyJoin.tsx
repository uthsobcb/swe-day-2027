"use client";

import { motion, useReducedMotion } from "motion/react";
import { Marker } from "@/components/ui/primitives";
import { HandArrow } from "@/components/illustrations/doodles";

const benefits: [string, string, string][] = [
  ["Level up", "practical technical skills", "#FCE45C"],
  ["Show off", "your projects and research", "#B9F568"],
  ["Meet", "industry professionals", "#DFEBFF"],
  ["Lead", "and learn real teamwork", "#FF8D86"],
  ["Explore", "new technologies", "#B5A2FF"],
  ["Find", "fellow innovators", "#FCE45C"],
  ["Compete", "and challenge yourself", "#B9F568"],
  ["Celebrate", "the SWE community", "#FF8D86"],
];

export function WhyJoin() {
  const reduce = useReducedMotion();
  return (
    <section id="why" aria-labelledby="why-title" className="relative bg-paper px-4 py-24 md:px-8 md:py-32">
      <div className="mx-auto grid max-w-[1400px] gap-12 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <Marker n="09" className="text-blue">Why join</Marker>
          <h2 id="why-title" className="font-display mt-6 text-[length:var(--text-big)] leading-[0.95] font-bold md:text-[length:var(--text-huge)]">
            COME FOR THE <span className="text-blue">EXPERIENCE.</span>
            <br />
            <span className="relative inline-block bg-ink px-3 text-yellow">LEAVE WITH MORE.</span>
          </h2>
          <p className="mt-6 max-w-md text-lg text-ink/75">One day you&apos;ll talk about long after. Here&apos;s what you can take home, all of it earned by showing up and getting stuck in.</p>
          <HandArrow className="mt-6 hidden w-32 rotate-[-20deg] lg:block" />
        </div>
        <ol className="border-t-[3px] border-ink">
          {benefits.map(([verb, rest, color], i) => (
            <motion.li
              key={verb}
              initial={reduce ? false : { x: i % 2 ? 80 : -80, opacity: 0 }}
              whileInView={{ x: 0, opacity: 1 }}
              viewport={{ once: true, margin: "0px 0px -8% 0px" }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
              className="group relative flex items-baseline gap-4 overflow-hidden border-b-[3px] border-ink py-5 md:gap-8"
            >
              <span aria-hidden className="absolute inset-0 -z-0 origin-left scale-x-0 transition-transform duration-500 ease-[var(--ease-out-expo)] group-hover:scale-x-100" style={{ background: color }} />
              <span className="mono-label relative">{String(i + 1).padStart(2, "0")}</span>
              <span className="font-display relative text-[clamp(1.6rem,3.6vw,3.2rem)] leading-none font-bold">
                {verb} <span className="font-normal text-ink/60 transition-colors group-hover:text-ink">{rest}</span>
              </span>
            </motion.li>
          ))}
        </ol>
      </div>
    </section>
  );
}
