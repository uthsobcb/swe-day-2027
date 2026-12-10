"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { getSegment } from "@/config/segments";
import { accentFg, accentHex, cn } from "@/lib/accent";
import { Marker } from "@/components/ui/primitives";
import { MaskText } from "@/components/animations/motion-kit";
import * as D from "@/components/illustrations/doodles";
import type { Accent } from "@/types";

type Zone = { id: string; name: string; accent: Accent; icon: React.ReactNode; pos: string; blurb: string; segments: string[] };

const zones: Zone[] = [
  { id: "innovation", name: "Innovation Zone", accent: "yellow", icon: <D.Bulb className="w-9" />, pos: "left-[6%] top-[10%]", blurb: "Where prototypes are born and projects meet their audience.", segments: ["ai-hackathon", "project-showcase"] },
  { id: "cyber", name: "Cyber Arena", accent: "lime", icon: <D.Shield className="w-9" />, pos: "left-[40%] top-[4%]", blurb: "Flags, exploits and bugs. Bring your sharpest thinking.", segments: ["capture-the-flag", "bug-hunting"] },
  { id: "research", name: "Research Hub", accent: "violet", icon: <D.Sparkle className="w-9" fill2="#B5A2FF" />, pos: "right-[5%] top-[16%]", blurb: "Posters, papers and hands-on learning.", segments: ["research-poster", "workshops"] },
  { id: "career", name: "Career Connect", accent: "ice", icon: <D.CapsuleTag className="w-12" />, pos: "left-[10%] bottom-[12%]", blurb: "Alumni, guests and panelists, plus the conversations that open doors.", segments: ["alumni-connect", "guest-talks", "workshops"] },
  { id: "sports", name: "Sports Arena", accent: "coral", icon: <D.Ball className="w-9" />, pos: "left-[42%] bottom-[6%]", blurb: "Futsal pitch and main ground. Step away from the screen.", segments: ["futsal", "outdoor-sports"] },
  { id: "stage", name: "Celebration Stage", accent: "navy", icon: <D.MusicNote className="w-8" fill2="#FCE45C" />, pos: "right-[7%] bottom-[14%]", blurb: "Culture, winners on stage and live music into the night.", segments: ["cultural-performance", "live-band"] },
];

export function Explore() {
  const [active, setActive] = useState(zones[0].id);
  const z = zones.find((x) => x.id === active)!;

  return (
    <section id="explore" aria-labelledby="explore-title" className="relative overflow-hidden bg-navy px-4 py-24 text-paper md:px-8 md:py-32" data-theme="dark">
      <div className="mx-auto max-w-[1400px]">
        <Marker n="03" className="text-lime">Festival map</Marker>
        <h2 id="explore-title" className="font-display mt-6 text-[length:var(--text-huge)] leading-[0.9] font-bold">
          <MaskText text="EXPLORE THE" /> <MaskText text="FESTIVAL." className="text-yellow" delay={0.1} />
        </h2>
        <p className="mt-4 max-w-xl text-paper/75">Six zones, one circuit. Pick a zone to see what&apos;s happening there. (A stylised map, not a campus layout.)</p>

        <div className="mt-12 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
          {/* Board */}
          <div className="relative rounded-[2rem] border-[3px] border-paper/80 bg-blue p-4 md:aspect-[16/10] md:p-0">
            <svg aria-hidden viewBox="0 0 1000 620" preserveAspectRatio="none" className="absolute inset-0 hidden h-full w-full md:block">
              <g fill="none" stroke="#FAFAF5" strokeOpacity=".35" strokeWidth="3">
                <path d="M170 120H450V70M450 70h120v60h300" />
                <path d="M170 120v200h-60v180h160" />
                <path d="M870 130v190h-80v170h-100" />
                <path d="M270 500h220v40h200" />
                <path d="M450 70v250h120v220" />
                <path d="M110 320h340M570 320h220" />
              </g>
              <g fill="none" stroke="#FCE45C" strokeWidth="3" strokeDasharray="10 14" className="[animation:var(--animate-dash)]">
                <path d="M170 120H450V70h120v60h300" />
                <path d="M270 500h220v40h200" />
                <path d="M110 320h340M570 320h220" />
              </g>
              {[[170, 120], [450, 70], [870, 130], [270, 500], [690, 540], [450, 320], [570, 320]].map(([x, y]) => (
                <circle key={`${x}${y}`} cx={x} cy={y} r="9" fill="#151515" stroke="#FAFAF5" strokeWidth="3" />
              ))}
              <rect x="430" y="250" width="160" height="140" rx="70" fill="#FAFAF5" stroke="#151515" strokeWidth="4" />
              <text x="510" y="330" textAnchor="middle" fontFamily="var(--font-space-grotesk)" fontWeight="700" fontSize="40" fill="#151515">SWE</text>
            </svg>

            <div role="group" aria-label="Festival zones" className="grid grid-cols-2 gap-3 md:contents">
              {zones.map((zone, i) => {
                const on = zone.id === active;
                return (
                  <button
                    key={zone.id}
                    type="button"
                    aria-pressed={on}
                    aria-controls="zone-panel"
                    onClick={() => setActive(zone.id)}
                    style={{ background: accentHex[zone.accent], color: accentFg[zone.accent] }}
                    className={cn(
                      "group flex items-center gap-3 rounded-full border-[3px] border-ink p-2 pr-4 text-left font-display font-bold shadow-hard-sm transition-transform duration-300 md:absolute",
                      zone.pos,
                      on ? "-translate-y-1 scale-105 shadow-hard ring-4 ring-yellow" : "hover:-translate-y-1 hover:-rotate-2",
                    )}
                  >
                    <span className="grid size-12 shrink-0 place-items-center rounded-full border-2 border-ink bg-paper transition-transform group-hover:rotate-12">{zone.icon}</span>
                    <span className="leading-tight">
                      <span className="mono-label block opacity-70">Zone 0{i + 1}</span>
                      {zone.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Panel */}
          <div id="zone-panel" aria-live="polite" className="relative min-h-80">
            <AnimatePresence mode="wait">
              <motion.div
                key={z.id}
                initial={{ opacity: 0, x: 40, rotate: 2 }}
                animate={{ opacity: 1, x: 0, rotate: 0 }}
                exit={{ opacity: 0, x: -40, rotate: -2 }}
                transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                style={{ background: accentHex[z.accent], color: accentFg[z.accent] }}
                className={cn("h-full rounded-[2rem] border-[3px] border-ink p-6 md:p-8", z.accent === "navy" && "border-paper")}
              >
                <p className="mono-label opacity-70">Now exploring</p>
                <h3 className="font-display mt-2 text-4xl leading-none font-bold md:text-5xl">{z.name}</h3>
                <p className="mt-3 opacity-85">{z.blurb}</p>
                <ul className="mt-6 space-y-2">
                  {z.segments.map((slug) => {
                    const s = getSegment(slug)!;
                    return (
                      <li key={slug}>
                        <Link href={`/segments/${slug}`} className="group flex items-center justify-between gap-3 rounded-2xl border-2 border-current px-4 py-3 font-bold transition-colors hover:bg-ink hover:text-paper">
                          <span>
                            {s.name}
                            <span className="block text-sm font-normal opacity-80">{s.description}</span>
                          </span>
                          <ArrowRight className="size-5 shrink-0 transition-transform group-hover:translate-x-1" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}
