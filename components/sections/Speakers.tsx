"use client";

import { useRef } from "react";
import Image from "next/image";
import { X } from "lucide-react";
import { speakerSlots, speakers } from "@/config/speakers";
import { accentFg, accentHex } from "@/lib/accent";
import { Announce, Marker } from "@/components/ui/primitives";
import { MaskText } from "@/components/animations/motion-kit";
import type { Speaker } from "@/types";

const shapes = ["rounded-full", "rounded-[2rem]", "rounded-t-full", "[clip-path:polygon(50%_0,100%_100%,0_100%)]", "rounded-[999px_999px_2rem_2rem]", "rounded-b-full"];

/** Reusable speaker card. Opens an accessible native <dialog> with the bio. */
export function SpeakerCard({ s, i }: { s: Speaker; i: number }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" onClick={() => ref.current?.showModal()} className="group w-full text-left">
        <div className="relative aspect-[4/5] overflow-hidden rounded-[1.75rem] border-[3px] border-ink" style={{ background: accentHex[s.accent] }}>
          {s.photo && <Image src={s.photo} alt="" fill sizes="(min-width:1024px) 25vw, 50vw" className={`object-cover grayscale transition-all duration-500 group-hover:scale-105 group-hover:grayscale-0 ${shapes[i % shapes.length]}`} />}
        </div>
        <p className="mono-label mt-3 text-blue">{s.role}</p>
        <p className="font-display text-2xl font-bold transition-transform group-hover:translate-x-1">{s.name}</p>
        <p className="text-sm text-ink/70">{s.title}, {s.organization}</p>
      </button>
      <dialog ref={ref} aria-label={s.name} className="m-auto max-w-lg rounded-[2rem] border-[3px] border-ink bg-paper p-0 backdrop:bg-ink/70" onClick={(e) => e.target === ref.current && ref.current?.close()}>
        <div className="p-8">
          <button type="button" onClick={() => ref.current?.close()} className="float-right grid size-10 place-items-center rounded-full border-2 border-ink" aria-label="Close">
            <X className="size-4" />
          </button>
          <p className="mono-label text-blue">{s.role}</p>
          <h3 className="font-display mt-2 text-4xl font-bold">{s.name}</h3>
          <p className="mt-1 text-ink/70">{s.title}, {s.organization}</p>
          <p className="mt-4 leading-relaxed">{s.bio}</p>
        </div>
      </dialog>
    </>
  );
}

function Slot({ role, accent, blurb, i }: (typeof speakerSlots)[number] & { i: number }) {
  return (
    <div className="group relative" style={{ rotate: `${[-2, 1.5, -1, 2, -1.5, 1][i]}deg` }}>
      <div className="relative grid aspect-[4/5] place-items-center overflow-hidden rounded-[1.75rem] border-[3px] border-ink transition-transform duration-500 group-hover:-translate-y-2" style={{ background: accentHex[accent], color: accentFg[accent] }}>
        <div className="halftone absolute inset-0 opacity-20" aria-hidden />
        <div aria-hidden className={`relative size-[55%] border-[3px] border-dashed border-current transition-transform duration-700 group-hover:rotate-12 ${shapes[i]}`} />
        <span aria-hidden className="font-display absolute text-7xl font-bold">?</span>
        <span className="mono-label absolute bottom-4 left-4 rounded-full bg-ink px-2.5 py-1 text-paper">Revealing soon</span>
      </div>
      <p className="font-display mt-4 text-2xl font-bold">{role}</p>
      <p className="text-sm text-ink/70">{blurb}</p>
    </div>
  );
}

export function Speakers({ headingLevel = 2 }: { headingLevel?: 1 | 2 }) {
  const H = headingLevel === 1 ? "h1" : "h2";
  return (
    <section id="guests" aria-labelledby="guests-title" className="relative overflow-hidden bg-paper px-4 py-24 md:px-8 md:py-32">
      <span aria-hidden className="font-display text-outline pointer-events-none absolute top-10 -left-[2vw] text-[18vw] leading-none font-bold whitespace-nowrap [--stroke:rgb(60_115_190/0.15)]">
        MINDS MINDS
      </span>
      <div className="relative mx-auto max-w-[1400px]">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <Marker n="06" className="text-blue">Guests, speakers & alumni</Marker>
            <H id="guests-title" className="font-display mt-6 text-[length:var(--text-giant)] leading-[0.85] font-bold">
              <MaskText text="MEET THE" /> <MaskText text="MINDS." className="text-blue" delay={0.1} />
            </H>
          </div>
          {speakers.length === 0 && <Announce className="text-blue">Speaker line-up announcement coming soon</Announce>}
        </div>
        <div className="mt-14 grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 lg:grid-cols-6 lg:gap-6">
          {speakers.length
            ? speakers.map((s, i) => <SpeakerCard key={s.id} s={s} i={i} />)
            : speakerSlots.map((slot, i) => <Slot key={slot.role} {...slot} i={i} />)}
        </div>
      </div>
    </section>
  );
}
