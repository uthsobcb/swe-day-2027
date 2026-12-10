"use client";

import { useEffect, useRef } from "react";
import { gsap } from "@/lib/gsap";
import { SegmentArt } from "@/components/illustrations/SegmentArt";
import * as D from "@/components/illustrations/doodles";
import { accentFg, accentHex } from "@/lib/accent";
import type { Accent } from "@/types";

const chapters: { word: string; accent: Accent; text: string; tags: string[]; art: React.ReactNode }[] = [
  {
    word: "BUILD",
    accent: "yellow",
    text: "Ship something real. Hackathon teams turn ideas into working AI prototypes while projects take the exhibition floor.",
    tags: ["AI Hackathon", "Project Showcase"],
    art: (<><SegmentArt art="hackathon" className="w-[80%]" /><D.Brackets className="absolute -top-4 -right-2 w-32" /></>),
  },
  {
    word: "COMPETE",
    accent: "coral",
    text: "Flags to capture, bugs to hunt, goals to score. Test your skills against the best in the department.",
    tags: ["Capture the Flag", "Bug Hunting", "Futsal", "Outdoor Sports"],
    art: (<><SegmentArt art="ctf" className="w-[78%]" /><D.Ball className="absolute -bottom-2 -left-4 w-24" /></>),
  },
  {
    word: "DISCOVER",
    accent: "violet",
    text: "Research posters, workshops and seminars. Find the idea that changes what you want to build next.",
    tags: ["Research Posters", "Workshops & Seminars"],
    art: (<><SegmentArt art="poster" className="w-[70%]" /><D.Ring className="absolute top-0 -left-6 w-36 [&]:animate-spin-slow" /></>),
  },
  {
    word: "CONNECT",
    accent: "ice",
    text: "Alumni who've been where you are. Guests and panelists who see where the industry is heading. Your next mentor might be here.",
    tags: ["Alumni Connect", "Guest Talks", "Panel Discussion"],
    art: (<><SegmentArt art="alumni" className="w-[80%]" /><D.CapsuleTag className="absolute -top-2 right-0 w-28 rotate-12" /></>),
  },
  {
    word: "CELEBRATE",
    accent: "navy",
    text: "Cultural performances, winners on stage, then live music into the evening. Code by day. Celebrate by night.",
    tags: ["Cultural Performance", "Prize Giving", "Live Band"],
    art: (<><SegmentArt art="band" className="w-[80%]" /><D.MusicNote className="absolute -top-6 -left-2 w-16" /><D.Star className="absolute right-2 bottom-0 w-14" /></>),
  },
];

export function Story() {
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const mm = gsap.matchMedia();
    mm.add("(min-width: 1024px) and (prefers-reduced-motion: no-preference)", () => {
      const panels = gsap.utils.toArray<HTMLElement>("[data-panel]", root.current);
      const tl = gsap.timeline({
        defaults: { ease: "power2.inOut" },
        scrollTrigger: { trigger: root.current, pin: true, start: "top top", end: () => `+=${innerHeight * (panels.length - 1) * 1.1}`, scrub: 0.8 },
      });
      panels.forEach((p, i) => {
        if (i === 0) return;
        const prev = panels[i - 1];
        const at = i - 1;
        tl.fromTo(p, { clipPath: "inset(100% 0% 0% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: 1 }, at)
          .to(prev.querySelector("[data-word]"), { yPercent: -40, scale: 0.85, opacity: 0.3, duration: 1 }, at)
          .to(prev.querySelector("[data-art]"), { y: -200, rotate: -12, duration: 1 }, at)
          .fromTo(p.querySelector("[data-word]"), { yPercent: 60 }, { yPercent: 0, duration: 1 }, at)
          .fromTo(p.querySelector("[data-art]"), { y: 260, rotate: 14, scale: 0.7 }, { y: 0, rotate: 0, scale: 1, duration: 1 }, at)
          .fromTo(p.querySelector("[data-copy]"), { y: 60, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6 }, at + 0.4)
          .to(root.current!.querySelector("[data-progress]"), { scaleX: (i + 1) / panels.length, duration: 1 }, at);
      });
    });
    return () => mm.revert();
  }, []);

  return (
    <section ref={root} aria-label="The SWE-DAY story: Build, Compete, Discover, Connect, Celebrate" className="relative overflow-hidden lg:motion-safe:h-svh">
      {chapters.map((c, i) => (
        <article
          key={c.word}
          data-panel
          style={{ background: accentHex[c.accent], color: accentFg[c.accent] }}
          className="grain relative flex min-h-svh items-center overflow-hidden px-4 py-24 md:px-8 lg:motion-safe:absolute lg:motion-safe:inset-0"
        >
          <span aria-hidden className="font-display text-outline pointer-events-none absolute -bottom-[4vw] left-0 text-[30vw] leading-none font-bold whitespace-nowrap opacity-15 [--stroke:currentColor]">
            {String(i + 1).padStart(2, "0")}
          </span>
          <div className="relative mx-auto grid w-full max-w-[1400px] items-center gap-10 lg:grid-cols-[1.25fr_1fr]">
            <div>
              <p className="mono-label">
                {String(i + 1).padStart(2, "0")} — {c.word}
              </p>
              <h2 data-word className="font-display mt-4 origin-left text-[clamp(3.6rem,13vw,13rem)] leading-[0.85] font-bold">
                {c.word}
                <span className={c.accent === "navy" ? "text-coral" : "text-blue"}>.</span>
              </h2>
              <div data-copy>
                <p className="mt-6 max-w-lg text-lg leading-relaxed md:text-xl">{c.text}</p>
                <ul className="mt-6 flex flex-wrap gap-2">
                  {c.tags.map((t) => (
                    <li key={t} className="mono-label rounded-full border-2 border-current px-3 py-1.5">{t}</li>
                  ))}
                </ul>
              </div>
            </div>
            <div data-art className="relative mx-auto flex aspect-square w-full max-w-md items-center justify-center rounded-full border-[3px] border-current">
              <div className="halftone absolute inset-6 rounded-full opacity-20" />
              {c.art}
            </div>
          </div>
        </article>
      ))}
      <div aria-hidden className="absolute inset-x-8 bottom-6 z-10 hidden h-1.5 overflow-hidden rounded-full bg-paper/30 mix-blend-difference lg:motion-safe:block">
        <div data-progress className="h-full origin-left scale-x-[0.2] bg-paper" />
      </div>
    </section>
  );
}
