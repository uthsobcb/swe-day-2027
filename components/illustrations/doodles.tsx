/* Original SVG doodle kit — ink outlines, flat accent fills, logo-derived geometry (capsule, circle, triangle). */
import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { fill2?: string };
const ink = "#151515";
const base = (p: P) => ({ fill: "none", stroke: ink, strokeWidth: 3, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, ...p });

export const Star = ({ fill2 = "#FCE45C", ...p }: P) => (
  <svg viewBox="0 0 64 64" {...base(p)}>
    <path d="M32 4l7 19 20 2-15 13 5 20-17-11-17 11 5-20L5 25l20-2z" fill={fill2} />
  </svg>
);

export const Sparkle = ({ fill2 = "#B9F568", ...p }: P) => (
  <svg viewBox="0 0 64 64" {...base(p)}>
    <path d="M32 3c3 18 11 26 29 29-18 3-26 11-29 29-3-18-11-26-29-29C21 29 29 21 32 3z" fill={fill2} />
  </svg>
);

export const HandArrow = (p: P) => (
  <svg viewBox="0 0 120 80" {...base(p)}>
    <path d="M6 60C30 70 70 66 88 40c6-9 8-18 6-28" strokeDasharray="0" />
    <path d="M80 18l14-8 6 16" />
  </svg>
);

export const Squiggle = (p: P) => (
  <svg viewBox="0 0 160 30" {...base(p)}>
    <path d="M3 15c10-14 20 14 30 0s20 14 30 0 20 14 30 0 20 14 30 0 20 14 30 0" />
  </svg>
);

export const Ring = ({ fill2 = "none", ...p }: P) => (
  <svg viewBox="0 0 120 120" {...base(p)}>
    <circle cx="60" cy="60" r="44" fill={fill2} />
    <ellipse cx="60" cy="60" rx="58" ry="16" strokeDasharray="6 7" className="[animation:var(--animate-dash)]" />
    <circle cx="112" cy="56" r="5" fill={ink} />
  </svg>
);

export const Triangle = ({ fill2 = "#3C73BE", ...p }: P) => (
  <svg viewBox="0 0 64 64" {...base(p)}>
    <path d="M32 6l28 52H4z" fill={fill2} />
  </svg>
);

export const CapsuleTag = ({ fill2 = "#3C73BE", ...p }: P) => (
  <svg viewBox="0 0 140 76" {...base(p)}>
    <rect x="3" y="3" width="134" height="70" rx="35" fill={fill2} />
    <rect x="36" y="15" width="90" height="46" rx="23" fill="#FAFAF5" />
    <circle cx="20" cy="38" r="6" fill="#FAFAF5" />
  </svg>
);

export const Terminal = ({ fill2 = "#14213D", ...p }: P) => (
  <svg viewBox="0 0 160 110" {...base(p)}>
    <rect x="3" y="3" width="154" height="104" rx="12" fill={fill2} />
    <path d="M3 26h154" />
    <circle cx="18" cy="15" r="4" fill="#FF8D86" />
    <circle cx="32" cy="15" r="4" fill="#FCE45C" />
    <circle cx="46" cy="15" r="4" fill="#B9F568" />
    <path d="M18 48l12 10-12 10" stroke="#B9F568" />
    <path d="M38 70h22" stroke="#FAFAF5" className="[animation:var(--animate-blink)]" />
    <path d="M18 88h70M98 88h30" stroke="#DFEBFF" strokeWidth="2.5" opacity=".6" />
  </svg>
);

export const Brackets = (p: P) => (
  <svg viewBox="0 0 120 80" {...base({ strokeWidth: 7, ...p })}>
    <path d="M38 8L8 40l30 32M82 8l30 32-30 32" />
    <path d="M68 6L52 74" stroke="#3C73BE" />
  </svg>
);

export const MusicNote = ({ fill2 = "#FF8D86", ...p }: P) => (
  <svg viewBox="0 0 64 80" {...base(p)}>
    <path d="M24 62V12l34-8v50" />
    <ellipse cx="15" cy="63" rx="11" ry="9" fill={fill2} />
    <ellipse cx="49" cy="55" rx="11" ry="9" fill={fill2} />
    <path d="M24 24l34-8" />
  </svg>
);

export const PixelHeart = ({ fill2 = "#FF8D86", ...p }: P) => (
  <svg viewBox="0 0 70 60" aria-hidden {...p}>
    {["0011011100", "0111111110", "0111111110", "0011111100", "0001111000", "0000110000"].map((row, y) =>
      row.split("").map((c, x) =>
        c === "1" ? <rect key={`${x}-${y}`} x={x * 7} y={y * 7 + 8} width="7" height="7" fill={fill2} stroke={ink} strokeWidth="1" /> : null,
      ),
    )}
  </svg>
);

export const Shield = ({ fill2 = "#B9F568", ...p }: P) => (
  <svg viewBox="0 0 64 76" {...base(p)}>
    <path d="M32 4l26 9v20c0 19-12 32-26 39C18 65 6 52 6 33V13z" fill={fill2} />
    <path d="M21 38l8 8 15-17" />
  </svg>
);

export const Bulb = ({ fill2 = "#FCE45C", ...p }: P) => (
  <svg viewBox="0 0 64 84" {...base(p)}>
    <path d="M32 6a22 22 0 00-13 40c3 3 5 7 5 11h16c0-4 2-8 5-11A22 22 0 0032 6z" fill={fill2} />
    <path d="M24 66h16M26 75h12M32 57V40l-6-6M32 40l6-6" />
  </svg>
);

export const Ball = (p: P) => (
  <svg viewBox="0 0 64 64" {...base(p)}>
    <circle cx="32" cy="32" r="28" fill="#FAFAF5" />
    <path d="M32 20l11 8-4 13H25l-4-13z" fill={ink} />
    <path d="M32 4v16M43 28l15-5M39 41l9 13M25 41l-9 13M21 28L6 23" />
  </svg>
);

export const NeuralNodes = ({ fill2 = "#FCE45C", ...p }: P) => (
  <svg viewBox="0 0 140 100" {...base({ strokeWidth: 2.5, ...p })}>
    {[[20, 20], [20, 50], [20, 80]].flatMap(([x1, y1]) =>
      [[70, 30], [70, 70]].map(([x2, y2]) => <path key={`${x1}${y1}${x2}${y2}`} d={`M${x1} ${y1}L${x2} ${y2}`} />),
    )}
    <path d="M70 30l50 20M70 70l50-20" />
    {[[20, 20], [20, 50], [20, 80], [70, 30], [70, 70]].map(([x, y]) => (
      <circle key={`${x}${y}`} cx={x} cy={y} r="9" fill="#FAFAF5" />
    ))}
    <circle cx="120" cy="50" r="13" fill={fill2} />
  </svg>
);
