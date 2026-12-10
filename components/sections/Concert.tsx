import { MaskText } from "@/components/animations/motion-kit";
import { CapsuleLink, Marker } from "@/components/ui/primitives";
import { MusicNote, Star } from "@/components/illustrations/doodles";

const bars = Array.from({ length: 48 }, (_, i) => i);

export function Concert() {
  return (
    <section id="concert" aria-labelledby="concert-title" data-theme="dark" className="grain relative overflow-hidden bg-ink px-4 py-24 text-paper md:px-8 md:py-36">
      {/* Stage lights */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 flex h-[90%] justify-around">
        {["#FF8D86", "#B5A2FF", "#FCE45C", "#3C73BE"].map((c, i) => (
          <span
            key={c}
            className="block h-full w-[30vw] origin-top opacity-25 mix-blend-screen blur-[2px]"
            style={{ background: `linear-gradient(to bottom, ${c}, transparent 85%)`, clipPath: "polygon(46% 0, 54% 0, 100% 100%, 0 100%)", animation: `beam ${6 + i}s ease-in-out ${i * -1.5}s infinite` }}
          />
        ))}
      </div>

      <div className="relative mx-auto max-w-[1400px]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Marker n="05" className="text-coral">After dark</Marker>
          {/* Day → night strip */}
          <div className="mono-label flex items-center gap-3 rounded-full border-2 border-paper/40 px-4 py-2">
            <span className="size-3 rounded-full bg-yellow" aria-hidden /> 9 AM · code
            <span className="h-0.5 w-16 bg-gradient-to-r from-yellow via-coral to-violet" aria-hidden />
            <span className="size-3 rounded-full border-2 border-paper bg-ink shadow-[inset_-3px_0_0_#FAFAF5]" aria-hidden /> 4 PM onwards · celebrate
          </div>
        </div>

        <h2 id="concert-title" className="font-display mt-10 text-[clamp(3.2rem,11vw,11rem)] leading-[0.82] font-bold tracking-[-0.06em]">
          <MaskText text="WE CODE HARD." />
          <span className="block text-coral">
            <MaskText text="WE CELEBRATE" delay={0.12} />
          </span>
          <span className="text-outline block [--stroke:#FAFAF5]">
            <MaskText text="HARDER." delay={0.24} />
          </span>
        </h2>

        <div className="mt-14 grid items-end gap-8 lg:grid-cols-[1fr_1.1fr]">
          <div>
            <p className="max-w-md text-lg text-paper/80">
              When the last submission lands and the trophies are handed out, the day turns into a night. Live band at Shadhinota Sammelon Kendro, with the whole department in one crowd.
            </p>
            <p className="mono-label mt-6 text-paper/60">Live Band · 4:00 – 6:30 PM · Tentative</p>
            <div className="mt-8">
              <CapsuleLink href="/segments/live-band" variant="paper">The Live Band night</CapsuleLink>
            </div>
          </div>

          {/* Poster */}
          <div className="relative rotate-[2deg] rounded-[2rem] border-[3px] border-paper bg-navy p-6 shadow-[10px_10px_0_#FF8D86] md:p-8">
            <Star className="absolute -top-8 -right-6 w-20 animate-spin-slow" fill2="#FCE45C" />
            <MusicNote className="absolute -bottom-8 -left-6 w-16 -rotate-12" fill2="#B5A2FF" />
            <div className="flex items-center justify-between">
              <span className="mono-label">SWE-DAY 2027 presents</span>
              <span className="mono-label rounded-full bg-coral px-2 py-1 text-ink">Live</span>
            </div>
            <div className="relative my-6 grid aspect-[16/9] place-items-center overflow-hidden rounded-2xl border-2 border-paper/30 bg-ink">
              <div className="halftone absolute inset-0 text-violet opacity-25" aria-hidden />
              <p className="font-display relative text-center text-[clamp(2rem,5vw,3.6rem)] leading-[0.9] font-bold">
                ARTIST
                <br />
                <span className="text-yellow">ANNOUNCEMENT</span>
                <br />
                COMING SOON
              </p>
            </div>
            {/* Sound wave */}
            <div aria-hidden className="flex h-16 items-end gap-[3px]">
              {bars.map((i) => (
                <span
                  key={i}
                  className="flex-1 origin-bottom rounded-full"
                  style={{ height: `${30 + ((i * 37) % 70)}%`, background: i % 5 ? "#FF8D86" : "#FCE45C", animation: `eq ${0.7 + (i % 6) * 0.15}s ease-in-out ${(i % 7) * -0.13}s infinite` }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
