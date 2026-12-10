"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring, useTransform, type MotionValue } from "motion/react";
import { gsap } from "@/lib/gsap";
import { event } from "@/config/event";
import { CapsuleLink, Sticker } from "@/components/ui/primitives";
import { fmtEventDate } from "@/lib/accent";
import * as D from "@/components/illustrations/doodles";

const words = ["builders", "hackers", "researchers", "athletes", "performers", "dreamers"];

type F = { el: React.ReactNode; className: string; depth: number; speed: number; from: [string, string, string]; delay: number; label?: string };

const floaters: F[] = [
  { el: <D.Terminal className="w-full" />, className: "right-[30%] bottom-[5%] hidden w-32 lg:block", depth: 26, speed: -0.25, from: ["-40vw", "0", "-25deg"], delay: 1.0, label: "coding" },
  { el: <D.NeuralNodes className="w-full" />, className: "right-[4%] top-[10%] w-20 md:top-[17%] md:w-40", depth: -30, speed: -0.45, from: ["40vw", "-10vh", "20deg"], delay: 1.1, label: "AI" },
  { el: <D.Shield className="w-full" />, className: "right-[22%] top-[11%] hidden w-12 md:block md:w-16", depth: 18, speed: -0.6, from: ["0", "-40vh", "40deg"], delay: 1.2, label: "security" },
  { el: <D.Ball className="w-full" />, className: "left-[44%] bottom-[9%] w-12 md:w-20", depth: -22, speed: 0.3, from: ["0", "40vh", "180deg"], delay: 1.3, label: "sports" },
  { el: <D.MusicNote className="w-full" />, className: "right-[6%] bottom-[22%] w-12 md:w-16", depth: 34, speed: -0.35, from: ["30vw", "20vh", "-30deg"], delay: 1.25, label: "music" },
  { el: <D.Bulb className="w-full" />, className: "left-[58%] top-[12%] hidden w-10 md:block md:w-14", depth: -16, speed: -0.5, from: ["-20vw", "-30vh", "-30deg"], delay: 1.35, label: "innovation" },
  { el: <D.Ring className="w-full" fill2="#DFEBFF" />, className: "-left-[3%] -bottom-[3%] hidden w-36 md:block [&_svg]:animate-spin-slow", depth: 14, speed: -0.15, from: ["-30vw", "30vh", "90deg"], delay: 1.15, label: "research" },
  { el: <D.PixelHeart className="w-full" />, className: "right-[14%] bottom-[7%] hidden w-14 md:block md:w-20", depth: -26, speed: -0.2, from: ["20vw", "40vh", "0deg"], delay: 1.4, label: "teamwork" },
  { el: <D.Sparkle className="w-full" />, className: "left-[56%] top-[24%] w-8 md:w-12", depth: 40, speed: -0.7, from: ["0", "-30vh", "90deg"], delay: 1.45 },
  { el: <D.Star className="w-full" />, className: "left-[44%] top-[71%] hidden w-10 lg:block", depth: -40, speed: -0.4, from: ["-30vw", "0", "-90deg"], delay: 1.5 },
];

function Floater({ f, mx, my }: { f: F; mx: MotionValue<number>; my: MotionValue<number> }) {
  const x = useTransform(mx, (v) => v * f.depth);
  const y = useTransform(my, (v) => v * f.depth);
  return (
    // layer 1: GSAP scroll parallax (data-speed) · layer 2: Motion pointer · layer 3: CSS entrance · layer 4: CSS idle float
    <div data-speed={f.speed} className={`pointer-events-none absolute ${f.className}`}>
      <motion.div style={{ x, y }}>
        <div className="enter-fly" style={{ "--fx": f.from[0], "--fy": f.from[1], "--fr": f.from[2], animationDelay: `${f.delay}s` } as React.CSSProperties}>
          <div className="animate-float" style={{ animationDelay: `${f.delay * -2}s` }}>
            {f.el}
          </div>
        </div>
      </motion.div>
    </div>
  );
}

export function Hero() {
  const root = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const mx = useSpring(useMotionValue(0), { stiffness: 60, damping: 20 });
  const my = useSpring(useMotionValue(0), { stiffness: 60, damping: 20 });
  const [w, setW] = useState(0);

  useEffect(() => {
    if (reduce) return;
    const id = setInterval(() => setW((i) => (i + 1) % words.length), 2200);
    return () => clearInterval(id);
  }, [reduce]);

  // Scroll-linked: title scales/translates away, floaters drift at different speeds.
  useEffect(() => {
    if (reduce || !root.current) return;
    const ctx = gsap.context(() => {
      const st = { trigger: root.current, start: "top top", end: "bottom top", scrub: true };
      gsap.to("[data-hero-title]", { scale: 0.82, yPercent: -18, ease: "none", scrollTrigger: st });
      gsap.to("[data-hero-year]", { xPercent: 12, ease: "none", scrollTrigger: st });
      gsap.utils.toArray<HTMLElement>("[data-speed]").forEach((el) => {
        gsap.to(el, { y: () => Number(el.dataset.speed) * innerHeight, ease: "none", scrollTrigger: st });
      });
    }, root);
    return () => ctx.revert();
  }, [reduce]);

  return (
    <section
      id="top"
      ref={root}
      aria-labelledby="hero-title"
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse" || reduce) return;
        mx.set(e.clientX / innerWidth - 0.5);
        my.set(e.clientY / innerHeight - 0.5);
      }}
      className="grain relative flex min-h-svh flex-col justify-center overflow-hidden bg-paper pb-24 pt-28 md:pt-24"
    >
      <div aria-hidden className="grid-paper absolute inset-0 text-navy [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
      {/* Logo-derived capsule outline */}
      <div aria-hidden data-speed="-0.1" className="absolute -right-[18vw] top-[38%] h-[36vw] w-[70vw] rounded-full border-[3px] border-blue/70" />
      <div aria-hidden data-speed="-0.05" className="absolute -right-[14vw] top-[calc(38%+9vw)] size-[6vw] rounded-full border-[3px] border-blue/70" />

      {floaters.map((f, i) => (
        <Floater key={i} f={f} mx={mx} my={my} />
      ))}

      <div className="relative z-10 mx-auto w-full max-w-[1500px] px-4 md:px-8">
        <div className="enter-fade mb-4 flex flex-wrap items-center gap-3 md:mb-2" style={{ animationDelay: "0.3s" }}>
          <p className="mono-label text-blue">The Ultimate Software Engineering Experience</p>
          <Sticker className="rotate-[-3deg]" color="bg-lime">{event.date ? fmtEventDate(event.date) : "Date: to be announced"}</Sticker>
        </div>

        <h1 id="hero-title" className="font-display leading-[0.82] font-bold tracking-[-0.06em]">
          <span data-hero-title className="block origin-left">
            <span className="block overflow-hidden pb-[0.06em] text-[clamp(4.2rem,20.5vw,21rem)]">
              <span className="enter-rise inline-block" style={{ animationDelay: "0.25s" }}>SWE</span>
              <span className="enter-rise inline-block text-blue" style={{ animationDelay: "0.35s" }}>-</span>
              <span className="enter-rise inline-block" style={{ animationDelay: "0.45s" }}>DAY</span>
            </span>
          </span>
          <span data-hero-year className="-mt-[2vw] block text-right">
            <span className="enter-pop inline-block text-[clamp(4.2rem,19vw,19rem)] text-blue" style={{ animationDelay: "0.7s" }}>
              2027<span className="text-yellow [-webkit-text-stroke:3px_#151515]">.</span>
            </span>
          </span>
        </h1>

        <div className="relative -mt-[4vw] grid gap-6 md:-mt-[11vw] md:max-w-[46%]">
          <p className="enter-fade font-display text-2xl font-bold md:text-4xl" style={{ animationDelay: "1.05s" }}>
            {event.taglines.primary.split(". ").map((t, i, a) => (
              <span key={t} className={["", "text-blue", "", "underline decoration-yellow decoration-[6px] underline-offset-4"][i]}>
                {t}
                {i < a.length - 1 ? ". " : ""}
              </span>
            ))}
          </p>
          <p className="enter-fade max-w-md text-base text-ink/75 md:text-lg" style={{ animationDelay: "1.15s" }}>
            A festival for the{" "}
            <span className="relative inline-grid h-[1.4em] overflow-hidden rounded-full bg-ink px-2.5 align-middle font-mono text-sm leading-[1.4em] text-yellow">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span key={words[w]} initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "-100%" }} transition={{ duration: 0.45, ease: [0.7, 0, 0.2, 1] }}>
                  {words[w]}
                </motion.span>
              </AnimatePresence>
            </span>{" "}
            of SWE. Presented by the {event.organizer.department}, {event.organizer.university}.
          </p>
          <div className="enter-fade flex flex-wrap items-center gap-3" style={{ animationDelay: "1.4s" }}>
            <CapsuleLink href="/register">Register Now</CapsuleLink>
            <CapsuleLink href="#segments" variant="paper" arrow={false}>
              Explore Segments
            </CapsuleLink>
          </div>
        </div>
      </div>

      <a href="#about" className="enter-fade absolute bottom-6 left-1/2 z-10 hidden -translate-x-1/2 flex-col items-center gap-2 md:flex" style={{ animationDelay: "1.8s" }}>
        <span className="mono-label">Scroll</span>
        <span className="flex h-11 w-7 justify-center rounded-full border-[2.5px] border-ink pt-2">
          <span className="size-1.5 rounded-full bg-ink [animation:scroll-dot_1.6s_ease-in-out_infinite]" />
        </span>
        <span className="sr-only">to About section</span>
      </a>
    </section>
  );
}

