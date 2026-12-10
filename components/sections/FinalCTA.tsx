"use client";

import { motion, useReducedMotion } from "motion/react";
import { CapsuleLink } from "@/components/ui/primitives";
import { Magnetic, MaskText } from "@/components/animations/motion-kit";
import * as D from "@/components/illustrations/doodles";

// Burst pieces: fly out from the centre when the section enters view.
const burst = [
  { el: <D.Star className="w-full" />, x: "-38vw", y: "-28vh", r: -40, w: "w-16 md:w-24" },
  { el: <D.Sparkle className="w-full" />, x: "36vw", y: "-30vh", r: 60, w: "w-12 md:w-20" },
  { el: <D.Triangle className="w-full" fill2="#FF8D86" />, x: "-42vw", y: "22vh", r: 120, w: "w-12 md:w-16" },
  { el: <D.CapsuleTag className="w-full" />, x: "38vw", y: "24vh", r: -15, w: "w-24 md:w-36" },
  { el: <D.MusicNote className="w-full" fill2="#B9F568" />, x: "-20vw", y: "36vh", r: 20, w: "w-10 md:w-14" },
  { el: <D.Brackets className="w-full" />, x: "22vw", y: "-38vh", r: -10, w: "w-16 md:w-24" },
  { el: <D.PixelHeart className="w-full" fill2="#FCE45C" />, x: "18vw", y: "38vh", r: 0, w: "w-12 md:w-16" },
  { el: <D.Ball className="w-full" />, x: "-30vw", y: "-4vh", r: 200, w: "hidden md:block md:w-16" },
  { el: <D.Bulb className="w-full" />, x: "44vw", y: "0vh", r: 15, w: "hidden md:block md:w-12" },
];

export function FinalCTA() {
  const reduce = useReducedMotion();
  return (
    <section id="join" aria-labelledby="final-title" className="grain relative flex min-h-svh items-center justify-center overflow-hidden bg-yellow px-4 py-28 text-center">
      <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
        {burst.map((b, i) => (
          <motion.div
            key={i}
            className={`absolute ${b.w}`}
            initial={reduce ? { x: b.x, y: b.y, rotate: b.r } : { x: 0, y: 0, scale: 0, rotate: 0 }}
            whileInView={{ x: b.x, y: b.y, scale: 1, rotate: b.r }}
            viewport={{ once: true, amount: 0.4 }}
            transition={{ type: "spring", stiffness: 70, damping: 11, delay: 0.25 + i * 0.04 }}
          >
            <div className="animate-float" style={{ animationDelay: `${i * -0.7}s` }}>{b.el}</div>
          </motion.div>
        ))}
      </div>

      <div className="relative z-10">
        <p className="mono-label">SWE-DAY 2027 · {"Build. Compete. Connect. Celebrate."}</p>
        <h2 id="final-title" className="font-display mt-6 text-[clamp(4rem,15vw,15rem)] leading-[0.8] font-bold tracking-[-0.06em]">
          <MaskText text={"THIS IS\nYOUR DAY."} stagger={0.1} />
        </h2>
        <p className="font-display mt-8 text-xl font-bold md:text-3xl">
          YOUR COMMUNITY. <span className="text-blue">YOUR IDEAS.</span> <span className="bg-ink px-2 text-yellow">YOUR MOMENT.</span>
        </p>
        <div className="mt-12">
          <Magnetic strength={0.25}>
            <CapsuleLink href="/register" variant="ink" size="xl" className="shadow-[8px_8px_0_#3C73BE]">
              BE PART OF SWE-DAY 2027
            </CapsuleLink>
          </Magnetic>
        </div>
      </div>
    </section>
  );
}
