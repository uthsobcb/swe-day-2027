import { CountUp, MaskText, Wipe } from "@/components/animations/motion-kit";
import { Marker } from "@/components/ui/primitives";
import { HandArrow, Squiggle, Triangle } from "@/components/illustrations/doodles";
import { event } from "@/config/event";

const pillars = [
  ["Learn", "beyond the syllabus, from people doing the work."],
  ["Show", "what you've built to the whole department."],
  ["Belong", "to a community bigger than your batch."],
];

export function About() {
  const a = event.plannedAttendance;
  return (
    <section id="about" aria-labelledby="about-title" className="relative overflow-hidden bg-paper px-4 pt-28 pb-24 md:px-8 md:pt-40">
      <span aria-hidden className="font-display text-outline pointer-events-none absolute -top-6 right-[-4vw] text-[22vw] leading-none font-bold [--stroke:rgb(21_21_21/0.1)]">
        ABOUT
      </span>
      <div className="relative mx-auto max-w-[1400px]">
        <Marker n="01" className="text-blue">About SWE-DAY</Marker>

        <div className="mt-8 grid gap-10 lg:grid-cols-12">
          <h2 id="about-title" className="font-display text-[length:var(--text-giant)] leading-[0.88] font-bold lg:col-span-7">
            <MaskText text={"MORE THAN\nJUST"} />{" "}
            <span className="relative inline-block">
              <MaskText text="CODE." className="text-blue" delay={0.15} />
              <Squiggle className="absolute -bottom-2 left-0 w-full text-coral" stroke="#FF8D86" />
            </span>
          </h2>
          <div className="self-end lg:col-span-5">
            <p className="text-lg leading-relaxed text-ink/80 md:text-xl">
              <strong className="font-display text-ink">SWE-DAY 2027</strong> celebrates the ideas, talent, creativity and community that define Software
              Engineering at Daffodil International University. Technical competitions, project showcases, research, sports, cultural performances
              and live music, all in one day, with the whole department in one place.
            </p>
            <p className="mt-4 text-lg leading-relaxed text-ink/80">You don&apos;t need to be the best programmer in the room. You just need to show up.</p>
          </div>
        </div>

        {/* Stats bento */}
        <div className="mt-16 grid grid-cols-2 gap-3 md:grid-cols-6 md:grid-rows-[auto_auto] md:gap-4">
          <Wipe className="col-span-2 md:col-span-3 md:row-span-2">
            <div className="grain relative flex h-full min-h-72 flex-col justify-between overflow-hidden rounded-[2rem] border-[3px] border-ink bg-blue p-6 text-paper md:p-8">
              <span className="mono-label">Planned participants</span>
              <div>
                <p className="font-display text-[clamp(4.5rem,13vw,11rem)] leading-[0.8] font-bold"><CountUp to={a.total} /></p>
                <p className="mt-3 max-w-xs text-sm text-paper/80">Students and faculty we&apos;re planning for. A target, not a registration count.</p>
              </div>
              <Triangle className="absolute top-6 right-6 w-14 animate-spin-slow" fill2="#FCE45C" />
            </div>
          </Wipe>
          <Wipe from="left" delay={0.1} className="md:col-span-2">
            <div className="flex h-full min-h-44 flex-col justify-between rounded-[2rem] border-[3px] border-ink bg-yellow p-6">
              <span className="mono-label">Students (planned)</span>
              <p className="font-display text-[clamp(3rem,7vw,5.5rem)] leading-none font-bold"><CountUp to={a.students} /></p>
            </div>
          </Wipe>
          <Wipe from="right" delay={0.2} className="md:col-span-1">
            <div className="flex h-full min-h-44 flex-col justify-between rounded-[2rem] border-[3px] border-ink bg-violet p-6">
              <span className="mono-label">Faculty (planned)</span>
              <p className="font-display text-[clamp(3rem,6vw,4.5rem)] leading-none font-bold"><CountUp to={a.faculty} /></p>
            </div>
          </Wipe>
          <Wipe delay={0.3} className="col-span-2 md:col-span-3">
            <div className="relative flex h-full min-h-44 items-center justify-between gap-4 overflow-hidden rounded-[2rem] border-[3px] border-ink bg-ink p-6 text-paper">
              <p className="font-display text-[clamp(2rem,4.5vw,3.6rem)] leading-[0.95] font-bold">
                One <span className="text-lime">incredible</span>
                <br /> festival.
              </p>
              <span aria-hidden className="font-display text-[9rem] leading-none font-bold text-lime/90">1</span>
            </div>
          </Wipe>
        </div>

        <div className="relative mt-16 grid gap-6 md:grid-cols-3">
          <HandArrow className="absolute -top-14 left-[30%] hidden w-28 -scale-x-100 rotate-12 md:block" />
          {pillars.map(([k, v], i) => (
            <p key={k} className="border-t-[3px] border-ink pt-4 text-lg">
              <span className="mono-label mr-2 text-blue">0{i + 1}</span>
              <strong className="font-display text-2xl">{k}</strong> {v}
            </p>
          ))}
        </div>
      </div>
    </section>
  );
}
