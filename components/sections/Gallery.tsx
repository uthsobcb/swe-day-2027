"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { motion, useReducedMotion } from "motion/react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { gsap } from "@/lib/gsap";
import { gallery } from "@/config/sponsors";
import { SegmentArt } from "@/components/illustrations/SegmentArt";
import { Announce, Marker } from "@/components/ui/primitives";
import { MaskText } from "@/components/animations/motion-kit";
import { accentHex } from "@/lib/accent";
import type { Accent, SegmentArtKey } from "@/types";

type Frame = { key: string; caption: string; alt: string; src?: string; w: number; h: number; art?: SegmentArtKey; accent?: Accent };

// Illustrated placeholder frames: clearly labelled, never presented as real photographs.
const placeholders: Frame[] = [
  { key: "p1", caption: "Departmental events", art: "talks", accent: "yellow", w: 4, h: 5 },
  { key: "p2", caption: "Student projects", art: "showcase", accent: "ice", w: 5, h: 4 },
  { key: "p3", caption: "Technical competitions", art: "hackathon", accent: "lime", w: 4, h: 5 },
  { key: "p4", caption: "Sports", art: "futsal", accent: "coral", w: 5, h: 4 },
  { key: "p5", caption: "Cultural programs", art: "cultural", accent: "violet", w: 4, h: 5 },
  { key: "p6", caption: "Community moments", art: "alumni", accent: "blue", w: 5, h: 4 },
].map((f) => ({ ...f, alt: `Illustrated placeholder for ${f.caption.toLowerCase()} — official photographs coming soon` }) as Frame);

const frames: Frame[] = gallery.length
  ? gallery.map((g) => ({ key: g.src, caption: g.caption, alt: g.alt, src: g.src, w: g.width, h: g.height }))
  : placeholders;

function FrameArt({ f, big }: { f: Frame; big?: boolean }) {
  if (f.src) return <Image src={f.src} alt={f.alt} fill sizes={big ? "90vw" : "(min-width:1024px) 30vw, 90vw"} className="object-cover" />;
  return (
    <div className="absolute inset-0 grid place-items-center" style={{ background: accentHex[f.accent!] }} role="img" aria-label={f.alt}>
      <div className="halftone absolute inset-0 opacity-15" />
      <SegmentArt art={f.art!} className="relative w-3/4" />
      <span className="mono-label absolute top-3 left-3 rounded-full bg-paper px-2 py-1 text-ink">Photo slot</span>
    </div>
  );
}

export function Gallery({ headingLevel = 2 }: { headingLevel?: 1 | 2 }) {
  const root = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const dlg = useRef<HTMLDialogElement>(null);
  const [idx, setIdx] = useState(0);
  const reduce = useReducedMotion();
  const H = headingLevel === 1 ? "h1" : "h2";

  // Desktop: pin + translate the row horizontally. Mobile/reduced motion: natural vertical masonry.
  useEffect(() => {
    const mm = gsap.matchMedia();
    mm.add("(min-width: 1024px) and (prefers-reduced-motion: no-preference)", () => {
      const el = track.current!;
      gsap.to(el, {
        x: () => -(el.scrollWidth - innerWidth + 64),
        ease: "none",
        scrollTrigger: { trigger: root.current, pin: true, start: "top top", end: () => `+=${el.scrollWidth - innerWidth}`, scrub: 0.6, invalidateOnRefresh: true },
      });
    });
    return () => mm.revert();
  }, []);

  const open = (i: number) => {
    setIdx(i);
    dlg.current?.showModal();
  };
  const step = (d: number) => setIdx((i) => (i + d + frames.length) % frames.length);

  return (
    <section ref={root} id="gallery" aria-labelledby="gallery-title" className="relative overflow-hidden bg-yellow px-4 py-24 md:px-8 lg:motion-safe:flex lg:motion-safe:h-svh lg:motion-safe:flex-col lg:motion-safe:justify-center lg:motion-safe:py-0">
      <div className="mx-auto w-full max-w-[1400px]">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Marker n="07">Gallery</Marker>
            <H id="gallery-title" className="font-display mt-4 text-[length:var(--text-huge)] leading-[0.88] font-bold">
              <MaskText text="MOMENTS THAT MATTER." />
            </H>
          </div>
          {gallery.length === 0 && <Announce>Illustrated slots · official photographs coming soon</Announce>}
        </div>
      </div>

      <div ref={track} className="mt-10 columns-1 gap-4 sm:columns-2 lg:columns-3 lg:motion-safe:flex lg:motion-safe:w-max lg:motion-safe:items-center lg:motion-safe:gap-10 lg:motion-safe:pl-[max(2rem,calc((100vw-1400px)/2))]">
        {frames.map((f, i) => (
          <motion.button
            key={f.key}
            type="button"
            onClick={() => open(i)}
            // observe the unclipped button; the clip-path reveal lives on the inner frame (a 0-height clip never intersects)
            initial={reduce ? false : "hidden"}
            whileInView="show"
            viewport={{ once: true, amount: 0.2 }}
            style={{ rotate: `${[-2, 2, -1, 1.5, -2.5, 1][i % 6]}deg` }}
            className="group mb-6 block w-full break-inside-avoid rounded-[1.5rem] border-[3px] border-ink bg-paper p-3 pb-4 text-left shadow-hard transition-transform hover:z-10 hover:scale-[1.03] lg:motion-safe:mb-0 lg:motion-safe:w-[clamp(18rem,26vw,26rem)] lg:motion-safe:shrink-0"
            aria-label={`Open: ${f.caption}`}
          >
            <motion.span
              variants={{ hidden: { clipPath: "inset(0 0 100% 0)" }, show: { clipPath: "inset(0 0 0% 0)" } }}
              transition={{ duration: 0.9, ease: [0.7, 0, 0.2, 1] }}
              className="relative block overflow-hidden rounded-xl border-2 border-ink"
              style={{ aspectRatio: `${f.w}/${f.h}` }}
            >
              <FrameArt f={f} />
            </motion.span>
            <span className="font-display mt-3 block text-xl font-bold">{f.caption}</span>
          </motion.button>
        ))}
      </div>

      <dialog
        ref={dlg}
        aria-label="Gallery viewer"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") step(1);
          if (e.key === "ArrowLeft") step(-1);
        }}
        onClick={(e) => e.target === dlg.current && dlg.current?.close()}
        className="m-auto w-[min(92vw,1000px)] rounded-[2rem] border-[3px] border-ink bg-paper p-0 backdrop:bg-ink/80"
      >
        <div className="p-4 md:p-6">
          <div className="flex items-center justify-between gap-3">
            <p className="font-display text-xl font-bold" aria-live="polite">
              {frames[idx].caption} <span className="mono-label text-ink/50">{idx + 1}/{frames.length}</span>
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={() => step(-1)} className="grid size-10 place-items-center rounded-full border-2 border-ink" aria-label="Previous"><ChevronLeft className="size-5" /></button>
              <button type="button" onClick={() => step(1)} className="grid size-10 place-items-center rounded-full border-2 border-ink" aria-label="Next"><ChevronRight className="size-5" /></button>
              <button type="button" autoFocus onClick={() => dlg.current?.close()} className="grid size-10 place-items-center rounded-full border-2 border-ink bg-ink text-paper" aria-label="Close viewer"><X className="size-5" /></button>
            </div>
          </div>
          <motion.div key={idx} initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="relative mt-4 overflow-hidden rounded-2xl border-2 border-ink" style={{ aspectRatio: `${frames[idx].w}/${frames[idx].h}`, maxHeight: "70vh" }}>
            <FrameArt f={frames[idx]} big />
          </motion.div>
        </div>
      </dialog>
    </section>
  );
}
