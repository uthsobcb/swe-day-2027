import { event } from "@/config/event";
import { Announce, CapsuleLink, Marker } from "@/components/ui/primitives";
import { MaskText } from "@/components/animations/motion-kit";
import { Star, Triangle } from "@/components/illustrations/doodles";

const contents = ["Student achievements", "Research", "Innovative projects", "Creative writing", "Faculty contributions", "Departmental milestones", "Event documentation"];

export function Magazine() {
  const link = event.magazine.publicationUrl ?? event.magazine.submissionUrl;
  return (
    <section id="magazine" aria-labelledby="mag-title" className="relative overflow-hidden bg-violet px-4 py-24 md:px-8 md:py-32">
      <div className="mx-auto grid max-w-[1400px] items-center gap-16 lg:grid-cols-2">
        {/* Magazine mockup: floats; cover swings open on hover/focus */}
        <div className="group relative mx-auto w-[min(78vw,380px)] [perspective:1600px]" tabIndex={0} aria-label="SWE-DAY 2027 magazine mockup">
          <div className="animate-float relative aspect-[3/4] [transform-style:preserve-3d]">
            {/* inner spread */}
            <div className="absolute inset-0 rounded-r-2xl border-[3px] border-ink bg-paper p-6 shadow-hard">
              <p className="mono-label text-blue">Contents</p>
              <ol className="mt-4 space-y-2 text-sm">
                {contents.map((c, i) => (
                  <li key={c} className="flex justify-between border-b border-dashed border-ink/30 pb-1">
                    <span>{c}</span>
                    <span className="font-mono">{String(4 + i * 6).padStart(2, "0")}</span>
                  </li>
                ))}
              </ol>
            </div>
            {/* cover */}
            <div className="absolute inset-0 origin-left rounded-r-2xl border-[3px] border-ink bg-blue p-6 text-paper transition-transform duration-1000 ease-[var(--ease-out-expo)] [backface-visibility:hidden] group-hover:[transform:rotateY(-62deg)] group-focus-visible:[transform:rotateY(-62deg)] motion-reduce:transition-none">
              <div className="halftone absolute inset-0 text-navy opacity-30" aria-hidden />
              <div className="relative flex h-full flex-col">
                <div className="flex justify-between">
                  <span className="mono-label">Commemorative issue</span>
                  <span className="mono-label">2027</span>
                </div>
                <p className="font-display mt-6 text-[4.2rem] leading-[0.8] font-bold">SWE<br />DAY</p>
                <p className="font-display text-outline text-[4.2rem] leading-[0.8] font-bold [--stroke:#FCE45C]">MAG.</p>
                <Triangle className="absolute right-0 bottom-16 w-20 rotate-12" fill2="#FCE45C" />
                <p className="mono-label mt-auto">Ideas · Research · Projects · People</p>
              </div>
            </div>
          </div>
          <Star className="absolute -top-8 -right-8 w-20 animate-spin-slow" />
          <span className="mono-label absolute -bottom-10 left-0 text-ink/70">Hover to open</span>
        </div>

        <div>
          <Marker n="08">The magazine</Marker>
          <h2 id="mag-title" className="font-display mt-6 text-[length:var(--text-huge)] leading-[0.88] font-bold">
            <MaskText text={"IDEAS WORTH\nPRINTING."} />
          </h2>
          <p className="mt-6 max-w-lg text-lg">
            A commemorative SWE-DAY magazine collecting the achievements, research, projects, writing and milestones of our community. Something to keep long after the day ends.
          </p>
          <ul className="mt-6 flex flex-wrap gap-2">
            {contents.map((c) => (
              <li key={c} className="mono-label rounded-full border-2 border-ink bg-paper px-3 py-1.5">{c}</li>
            ))}
          </ul>
          <div className="mt-8">
            {link ? (
              <CapsuleLink href={link} variant="ink">{event.magazine.publicationUrl ? "Read the magazine" : "Submission guidelines"}</CapsuleLink>
            ) : (
              <Announce>Submission instructions coming soon</Announce>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
