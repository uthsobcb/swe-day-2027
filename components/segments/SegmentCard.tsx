"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { Segment } from "@/types";
import { accentFg, accentHex, cn } from "@/lib/accent";
import { categoryLabel } from "@/config/segments";
import { SegmentArt } from "@/components/illustrations/SegmentArt";

const span: Record<Segment["size"], string> = {
  xl: "sm:col-span-2 lg:row-span-2",
  lg: "sm:col-span-2",
  md: "lg:row-span-2",
  sm: "",
};

function tilt(e: React.PointerEvent<HTMLElement>) {
  if (e.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const r = e.currentTarget.getBoundingClientRect();
  const px = (e.clientX - r.left) / r.width - 0.5;
  const py = (e.clientY - r.top) / r.height - 0.5;
  e.currentTarget.style.setProperty("--ry", `${px * 8}deg`);
  e.currentTarget.style.setProperty("--rx", `${-py * 8}deg`);
  e.currentTarget.style.setProperty("--mx", `${px * 24}px`);
  e.currentTarget.style.setProperty("--my", `${py * 24}px`);
}
function untilt(e: React.PointerEvent<HTMLElement>) {
  ["--rx", "--ry", "--mx", "--my"].forEach((p) => e.currentTarget.style.setProperty(p, "0"));
}

export const segmentSpan = span;

export function SegmentCard({ s, index }: { s: Segment; index: number }) {
  const solid = s.size === "xl" || s.size === "lg";
  // Dual-tone segments (CTF, Live Band) render on navy with the other accent as highlight.
  const dark = s.accent === "navy" || s.accent2 === "navy";
  const fill = dark ? accentHex.navy : accentHex[s.accent];
  const fg = dark ? accentHex.paper : accentFg[s.accent];
  const hi = dark ? accentHex[s.accent === "navy" ? s.accent2! : s.accent] : accentHex.ink;

  return (
    <Link
      href={`/segments/${s.slug}`}
      onPointerMove={tilt}
      onPointerLeave={untilt}
      style={{ "--fill": fill, "--fg": fg, "--hi": hi, "--hi-fg": dark ? accentHex.ink : accentHex.paper } as React.CSSProperties}
      className={cn(
        "group relative flex h-full min-h-64 flex-col overflow-hidden rounded-[1.75rem] border-[3px] border-ink p-5 md:p-6",
        "[transform:perspective(900px)_rotateX(var(--rx,0))_rotateY(var(--ry,0))] transition-[transform,background-color,color,box-shadow] duration-500 ease-[var(--ease-out-expo)]",
        "hover:shadow-hard focus-visible:shadow-hard",
        solid ? "bg-[var(--fill)] text-[var(--fg)]" : "bg-paper text-ink hover:bg-[var(--fill)] hover:text-[var(--fg)] focus-visible:bg-[var(--fill)] focus-visible:text-[var(--fg)]",
      )}
    >
      {/* Animated marching border on hover */}
      <svg aria-hidden className="pointer-events-none absolute inset-1.5 h-[calc(100%-12px)] w-[calc(100%-12px)] opacity-0 transition-opacity group-hover:opacity-100">
        <rect x="1" y="1" width="99%" height="98%" rx="22" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="8 8" className="[animation:var(--animate-dash)]" />
      </svg>

      <div className="relative z-10 flex items-start justify-between gap-3">
        <span className="mono-label opacity-80">
          {String(index + 1).padStart(2, "0")} · {categoryLabel(s.category)}
        </span>
        <span className="grid size-10 shrink-0 place-items-center rounded-full border-[2.5px] border-current transition-transform duration-500 group-hover:rotate-45 group-hover:border-[var(--hi)] group-hover:bg-[var(--hi)] group-hover:text-[var(--hi-fg)]">
          <ArrowUpRight className="size-5" />
        </span>
      </div>

      <div
        className={cn(
          "pointer-events-none relative my-auto self-center transition-transform duration-700 ease-[var(--ease-out-expo)] [transform:translate(var(--mx,0),var(--my,0))]",
          s.size === "xl" ? "w-[82%] max-w-md py-4" : s.size === "md" ? "w-[90%] py-4" : s.size === "lg" ? "absolute right-4 bottom-4 w-[42%] max-w-60 opacity-90" : "w-2/3 py-2",
        )}
      >
        <SegmentArt art={s.art} className="w-full" />
      </div>

      <div className={cn("relative z-10 mt-auto", s.size === "lg" && "max-w-[58%]")}>
        <h3
          className={cn(
            "font-display leading-[0.9] font-bold",
            s.size === "xl" ? "text-[clamp(2.6rem,5vw,4.6rem)]" : s.size === "lg" ? "text-[clamp(2rem,3.4vw,3rem)]" : "text-[1.9rem]",
          )}
        >
          {s.name}
        </h3>
        {/* Hover-triggered reveal on desktop; always visible on touch/small screens */}
        <div className="grid transition-[grid-template-rows] duration-500 lg:grid-rows-[0fr] lg:group-hover:grid-rows-[1fr] lg:group-focus-visible:grid-rows-[1fr]">
          <div className="overflow-hidden">
            <p className="mt-2 max-w-sm text-sm leading-snug opacity-85">{s.description}</p>
            <span className="mono-label mt-3 inline-flex items-center gap-1 underline decoration-2 underline-offset-4">{s.cta}</span>
          </div>
        </div>
      </div>
    </Link>
  );
}
