/* One original illustration per segment. Hover motion is pure CSS (parent needs `group`). */
import type { SegmentArtKey } from "@/types";

const ink = "#151515";
const s = { fill: "none", stroke: ink, strokeWidth: 3, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const hov = "transition-transform duration-500 ease-[var(--ease-out-expo)]";

export function SegmentArt({ art, className }: { art: SegmentArtKey; className?: string }) {
  return (
    <svg viewBox="0 0 200 160" className={className} aria-hidden {...s}>
      {scenes[art]}
    </svg>
  );
}

const scenes: Record<SegmentArtKey, React.ReactNode> = {
  hackathon: (
    <>
      <rect x="20" y="30" width="120" height="86" rx="10" fill="#14213D" />
      <path d="M20 50h120" />
      <path d="M36 70l10 8-10 8" stroke="#FCE45C" />
      <path d="M54 88h30" stroke="#FAFAF5" className="[animation:var(--animate-blink)]" />
      <g className={`${hov} group-hover:translate-x-2 group-hover:-translate-y-2`}>
        {[[150, 40], [178, 66], [150, 92], [126, 128]].map(([x, y], i, a) => (
          <path key={i} d={`M${x} ${y}L${a[(i + 1) % a.length][0]} ${a[(i + 1) % a.length][1]}`} strokeWidth="2.5" />
        ))}
        {[[150, 40], [178, 66], [150, 92], [126, 128]].map(([x, y]) => (
          <circle key={`${x}${y}`} cx={x} cy={y} r="9" fill="#FCE45C" />
        ))}
      </g>
    </>
  ),
  ctf: (
    <>
      <rect x="18" y="24" width="140" height="100" rx="10" fill="#14213D" />
      {[0, 1, 2, 3, 4].map((r) => (
        <text key={r} x="30" y={50 + r * 16} fill="#B9F568" stroke="none" fontFamily="monospace" fontSize="12">
          {["$ nc arena 1337", "> flag{????????}", "> decoding...", "> 0x53 0x57 0x45", "> access_"][r]}
        </text>
      ))}
      <g className={`${hov} origin-[160px_120px] group-hover:-rotate-12`}>
        <path d="M160 140V64" />
        <path d="M160 66h30l-8 12 8 12h-30z" fill="#B9F568" />
      </g>
    </>
  ),
  bug: (
    <>
      <rect x="14" y="20" width="110" height="120" rx="10" fill="#FAFAF5" />
      {[40, 58, 76, 94, 112].map((y, i) => (
        <path key={y} d={`M30 ${y}h${[70, 50, 80, 40, 60][i]}`} strokeWidth="4" stroke={i === 2 ? "#FF8D86" : "#151515"} opacity={i === 2 ? 1 : 0.25} />
      ))}
      <g className={`${hov} group-hover:-translate-x-10 group-hover:translate-y-1`}>
        <circle cx="140" cy="78" r="30" fill="#DFEBFF" fillOpacity=".7" />
        <path d="M162 100l26 26" strokeWidth="8" />
      </g>
      <g transform="translate(70 70)">
        <ellipse cx="0" cy="6" rx="9" ry="12" fill="#FF8D86" />
        <path d="M-9 0l-8-5M9 0l8-5M-9 8h-9M9 8h9M-7 15l-7 6M7 15l7 6M-3-6l-4-7M3-6l4-7" strokeWidth="2" />
      </g>
    </>
  ),
  showcase: (
    <>
      <rect x="20" y="50" width="96" height="70" rx="8" fill="#FAFAF5" className={`${hov} group-hover:-translate-y-3`} />
      <rect x="84" y="24" width="96" height="70" rx="8" fill="#DFEBFF" className={`${hov} group-hover:translate-x-2 group-hover:-translate-y-5`} />
      <path d="M96 40h40M96 54h60M96 68h28" strokeWidth="4" />
      <circle cx="44" cy="78" r="12" fill="#FCE45C" />
      <path d="M64 74h36M64 88h24" strokeWidth="4" />
      <path d="M40 140h120" />
      <path d="M60 140l10-20h60l10 20" fill="#3C73BE" />
    </>
  ),
  poster: (
    <>
      <g className={`${hov} origin-center group-hover:rotate-3`}>
        <rect x="40" y="10" width="110" height="140" rx="6" fill="#FAFAF5" />
        <path d="M54 30h82" strokeWidth="6" />
        <rect x="54" y="44" width="38" height="40" fill="#B5A2FF" />
        <path d="M100 50h36M100 62h30M100 74h36" strokeWidth="2.5" />
        <path d="M54 130V112M70 130V100M86 130V106M102 130V92M118 130V98M134 130V88" strokeWidth="6" stroke="#3C73BE" />
      </g>
      <circle cx="170" cy="40" r="16" fill="#FCE45C" className="[animation:var(--animate-float)]" />
    </>
  ),
  alumni: (
    <>
      <path d="M52 56L100 104 150 56M52 56l98 0" strokeDasharray="6 6" className="[animation:var(--animate-dash)]" />
      {[[52, 56, "#3C73BE"], [150, 56, "#FCE45C"], [100, 104, "#B5A2FF"]].map(([x, y, c]) => (
        <g key={`${x}`} className={`${hov} group-hover:-translate-y-2`}>
          <circle cx={x as number} cy={y as number} r="24" fill="#FAFAF5" />
          <circle cx={x as number} cy={(y as number) - 5} r="8" fill={c as string} />
          <path d={`M${(x as number) - 13} ${(y as number) + 15}c4-10 22-10 26 0`} />
        </g>
      ))}
      <path d="M86 136l14-12 14 12" fill="#151515" />
    </>
  ),
  workshop: (
    <>
      <rect x="20" y="22" width="150" height="100" rx="6" fill="#FAFAF5" />
      <path d="M40 50c20-20 40 20 60 0s30-10 50 6" stroke="#3C73BE" strokeWidth="4" />
      <path d="M42 92h40M42 104h26" />
      <rect x="110" y="80" width="40" height="28" rx="4" fill="#FCE45C" className={`${hov} group-hover:-rotate-6 origin-[130px_94px]`} />
      <path d="M60 122l-14 26M130 122l14 26" />
      <path d="M176 18l-30 40" strokeWidth="6" className={`${hov} group-hover:translate-x-1`} />
    </>
  ),
  talks: (
    <>
      <rect x="84" y="20" width="36" height="58" rx="18" fill="#FAFAF5" className={`${hov} group-hover:-translate-y-2`} />
      <path d="M72 62c0 20 14 30 30 30s30-10 30-30M102 92v30M80 124h44" />
      <path d="M20 30h46v28H36l-10 10V58h-6z" fill="#FCE45C" className={`${hov} group-hover:-translate-x-2`} />
      <path d="M138 70h46v28h-6v10l-10-10h-30z" fill="#DFEBFF" className={`${hov} group-hover:translate-x-2`} />
      <path d="M28 44h30M146 84h30" />
    </>
  ),
  futsal: (
    <>
      <rect x="10" y="30" width="180" height="110" rx="6" fill="#3C73BE" />
      <path d="M100 30v110" stroke="#FAFAF5" />
      <circle cx="100" cy="85" r="22" stroke="#FAFAF5" />
      <path d="M10 62h22v46H10M190 62h-22v46h22" stroke="#FAFAF5" />
      <g className={`${hov} group-hover:translate-x-12 group-hover:-translate-y-4`}>
        <path d="M26 92h40M34 102h24" stroke="#B9F568" strokeWidth="4" />
        <circle cx="80" cy="96" r="12" fill="#FAFAF5" />
        <path d="M80 90l5 4-2 6h-6l-2-6z" fill={ink} strokeWidth="1.5" />
      </g>
    </>
  ),
  outdoor: (
    <>
      <path d="M10 130h180" />
      <path d="M20 130c30-50 130-50 160 0" strokeDasharray="8 8" className="[animation:var(--animate-dash)]" />
      <g className={`${hov} group-hover:translate-x-6`}>
        <circle cx="96" cy="44" r="10" fill="#FF8D86" />
        <path d="M94 56l-6 30 18 12 4 26M88 86l-18 22M90 64l24 8 10-12M92 64l-18 4-8 14" />
      </g>
      <path d="M140 40h40M150 54h30M160 68h20" strokeWidth="4" stroke="#FF8D86" />
    </>
  ),
  cultural: (
    <>
      <path d="M10 26h180M10 26c10 40 30 50 40 0M190 26c-10 40-30 50-40 0" fill="#B5A2FF" />
      <path d="M30 140h140v-14H30z" fill="#151515" />
      <g className={`${hov} origin-[100px_90px] group-hover:rotate-6`}>
        <path d="M78 62c0 26 10 36 22 36s22-10 22-36z" fill="#FCE45C" />
        <path d="M88 74h6M106 74h6M90 86c6 5 14 5 20 0" />
      </g>
      <circle cx="150" cy="96" r="5" fill="#FF8D86" />
      <circle cx="54" cy="104" r="4" fill="#B9F568" />
    </>
  ),
  band: (
    <>
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => (
        <rect key={i} x={18 + i * 16} y="40" width="9" height="90" rx="4" fill={i % 3 ? "#FF8D86" : "#FCE45C"} stroke="none"
          style={{ transformOrigin: `${22 + i * 16}px 130px`, animation: `eq ${0.8 + (i % 4) * 0.18}s ease-in-out ${i * 0.07}s infinite` }} />
      ))}
      <path d="M10 140h180" stroke="#FAFAF5" />
    </>
  ),
};
