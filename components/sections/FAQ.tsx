"use client";

import { useId, useState } from "react";
import { Plus } from "lucide-react";
import { Marker } from "@/components/ui/primitives";
import { MaskText } from "@/components/animations/motion-kit";
import { faqs } from "@/config/faqs";
import { cn } from "@/lib/accent";

export function FAQ() {
  const [open, setOpen] = useState<number | null>(0);
  const base = useId();
  return (
    <section id="faq" aria-labelledby="faq-title" className="relative bg-lime px-4 py-24 md:px-8 md:py-32">
      <div className="mx-auto grid max-w-[1400px] gap-12 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <Marker n="11">FAQ</Marker>
          <h2 id="faq-title" className="font-display mt-6 text-[length:var(--text-huge)] leading-[0.88] font-bold">
            <MaskText text={"GOOD\nQUESTIONS."} />
          </h2>
        </div>
        <ul className="space-y-3">
          {faqs.map((f, i) => {
            const on = open === i;
            return (
              <li key={f.q} className={cn("rounded-[1.5rem] border-[3px] border-ink bg-paper transition-shadow", on && "shadow-hard")}>
                <h3>
                  <button
                    type="button"
                    id={`${base}-q${i}`}
                    aria-expanded={on}
                    aria-controls={`${base}-a${i}`}
                    onClick={() => setOpen(on ? null : i)}
                    className="font-display flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-lg font-bold md:text-xl"
                  >
                    {f.q}
                    <span className={cn("grid size-9 shrink-0 place-items-center rounded-full border-[2.5px] border-ink transition-transform duration-300", on && "rotate-45 bg-yellow")}>
                      <Plus className="size-4" aria-hidden />
                    </span>
                  </button>
                </h3>
                <div
                  id={`${base}-a${i}`}
                  role="region"
                  aria-labelledby={`${base}-q${i}`}
                  className={cn("grid transition-[grid-template-rows] duration-500 ease-[var(--ease-out-expo)]", on ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}
                  inert={!on}
                >
                  <div className="overflow-hidden">
                    <p className="px-5 pb-5 leading-relaxed text-ink/80">{f.a}</p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
