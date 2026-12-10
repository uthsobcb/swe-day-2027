"use client";

import { motion, useReducedMotion } from "motion/react";
import { useMemo } from "react";

const COLORS = ["#FCE45C", "#B9F568", "#B5A2FF", "#FF8D86", "#3C73BE", "#DFEBFF"];

/** One-shot celebratory burst. Renders nothing when the user prefers reduced motion. */
export function Confetti({ count = 46 }: { count?: number }) {
  const reduce = useReducedMotion();
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        // deterministic pseudo-random spread
        const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
        return { x: (r(1) - 0.5) * 900, y: 380 + r(2) * 320, rot: (r(3) - 0.5) * 900, delay: r(4) * 0.25, w: 6 + r(5) * 8, h: 10 + r(6) * 10, c: COLORS[i % COLORS.length], round: i % 3 === 0 };
      }),
    [count],
  );
  if (reduce) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-20 flex justify-center overflow-visible">
      {pieces.map((p, i) => (
        <motion.span
          key={i}
          className="absolute top-10 border border-ink/40"
          style={{ width: p.w, height: p.round ? p.w : p.h, background: p.c, borderRadius: p.round ? 999 : 2 }}
          initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }}
          animate={{ x: p.x, y: [0, -160 - (i % 5) * 30, p.y], rotate: p.rot, opacity: [1, 1, 0] }}
          transition={{ duration: 1.9, delay: p.delay, ease: "easeOut", times: [0, 0.35, 1] }}
        />
      ))}
    </div>
  );
}
