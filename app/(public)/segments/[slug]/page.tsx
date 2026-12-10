import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Check } from "lucide-react";
import { categoryLabel, getSegment, segments } from "@/config/segments";
import { fmtTime, scheduleFor, venueName } from "@/config/schedule";
import { accentFg, accentHex } from "@/lib/accent";
import { SegmentArt } from "@/components/illustrations/SegmentArt";
import { SegmentCard } from "@/components/segments/SegmentCard";
import { Announce, CapsuleLink } from "@/components/ui/primitives";
import { MaskText } from "@/components/animations/motion-kit";
import { Sparkle, Star } from "@/components/illustrations/doodles";

// All slugs are prerendered; unknown slugs 404, so a blocking fallback is fine.
export const instant = false;
export const generateStaticParams = () => segments.map((s) => ({ slug: s.slug }));

export async function generateMetadata(props: PageProps<"/segments/[slug]">): Promise<Metadata> {
  const s = getSegment((await props.params).slug);
  if (!s) return {};
  return { title: s.name, description: `${s.description} Part of SWE-DAY 2027.`, alternates: { canonical: `/segments/${s.slug}` }, openGraph: { title: `${s.name} · SWE-DAY 2027`, description: s.description } };
}

function Fact({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="rounded-2xl border-[2.5px] border-ink bg-paper p-4">
      <dt className="mono-label text-ink/60">{label}</dt>
      <dd className="font-display mt-2 text-lg font-bold">{value ?? <Announce className="text-ink/70">To be announced</Announce>}</dd>
    </div>
  );
}

function ListOrPending({ items, empty }: { items: string[] | null; empty: string }) {
  if (!items?.length) return <Announce>{empty}</Announce>;
  return (
    <ul className="space-y-2">
      {items.map((r) => (
        <li key={r} className="flex gap-2"><Check className="mt-1 size-4 shrink-0" />{r}</li>
      ))}
    </ul>
  );
}

export default async function SegmentPage(props: PageProps<"/segments/[slug]">) {
  const s = getSegment((await props.params).slug);
  if (!s) notFound();
  const dark = s.accent === "navy" || s.accent2 === "navy";
  const bg = dark ? accentHex.navy : accentHex[s.accent];
  const fg = dark ? accentHex.paper : accentFg[s.accent];
  const hi = s.accent2 ? accentHex[s.accent === "navy" ? s.accent2 : s.accent] : accentHex.blue;
  const slots = scheduleFor(s.slug);
  const venues = [...new Set(slots.flatMap((e) => e.venues))].map(venueName);
  const related = [...segments.filter((x) => x.category === s.category && x.slug !== s.slug), ...segments.filter((x) => x.category !== s.category)].slice(0, 3);
  const d = s.details;

  return (
    <article>
      {/* Segment hero */}
      <header className="grain relative overflow-hidden px-4 pt-32 pb-16 md:px-8 md:pt-40" style={{ background: bg, color: fg }}>
        <span aria-hidden className="font-display text-outline pointer-events-none absolute -right-[3vw] -bottom-[5vw] text-[28vw] leading-none font-bold whitespace-nowrap opacity-20 [--stroke:currentColor]">
          {s.short.toUpperCase()}
        </span>
        <div className="relative mx-auto grid max-w-[1400px] items-end gap-10 lg:grid-cols-[1.3fr_1fr]">
          <div>
            <Link href="/segments" className="mono-label inline-flex items-center gap-2 hover:underline"><ArrowLeft className="size-4" /> All segments</Link>
            <p className="mono-label mt-8">{s.group} · {categoryLabel(s.category)}</p>
            <h1 className="font-display mt-4 text-[clamp(3rem,9vw,8.5rem)] leading-[0.85] font-bold">
              <MaskText text={s.name} onMount />
            </h1>
            <p className="mt-6 max-w-xl text-xl">{s.description}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <CapsuleLink href={`/register?segment=${s.slug}`}>Register for {s.short}</CapsuleLink>
            </div>
          </div>
          <div className="relative">
            <Star className="absolute -top-6 left-0 w-16 animate-spin-slow" fill2={hi} />
            <Sparkle className="absolute right-0 bottom-0 w-12 animate-float" />
            <div className="group mx-auto aspect-square max-w-md rounded-full border-[3px] border-current p-10">
              <SegmentArt art={s.art} className="h-full w-full" />
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1400px] gap-16 px-4 py-20 md:px-8 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-14">
          <section aria-labelledby="obj">
            <h2 id="obj" className="font-display text-4xl font-bold">Why take part</h2>
            <ol className="mt-6 space-y-3">
              {s.objectives.map((o, i) => (
                <li key={o} className="flex gap-4 border-b-2 border-ink/15 pb-3 text-lg">
                  <span className="font-display text-2xl font-bold" style={{ color: dark ? hi : accentHex.blue }}>0{i + 1}</span>
                  {o}
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="rules">
            <h2 id="rules" className="font-display text-4xl font-bold">Rules & regulations</h2>
            <div className="mt-6"><ListOrPending items={d.rules} empty="Official rules coming soon" /></div>
          </section>

          <section aria-labelledby="judging">
            <h2 id="judging" className="font-display text-4xl font-bold">Judging criteria</h2>
            <div className="mt-6">{s.competitive ? <ListOrPending items={d.judging} empty="Judging criteria coming soon" /> : <p className="text-ink/70">Not a judged segment.</p>}</div>
          </section>

          <section aria-labelledby="req">
            <h2 id="req" className="font-display text-4xl font-bold">Requirements</h2>
            <div className="mt-6"><ListOrPending items={d.requirements} empty="Requirements coming soon" /></div>
          </section>

          <section aria-labelledby="seg-faq">
            <h2 id="seg-faq" className="font-display text-4xl font-bold">FAQ</h2>
            <div className="mt-6 space-y-3">
              {s.faqs.map((f) => (
                <details key={f.q} className="group rounded-2xl border-[2.5px] border-ink bg-paper p-4 open:shadow-hard-sm">
                  <summary className="font-display cursor-pointer list-none text-lg font-bold marker:hidden">
                    <span className="mr-2 inline-block transition-transform group-open:rotate-45">+</span>
                    {f.q}
                  </summary>
                  <p className="mt-3 text-ink/80">{f.a}</p>
                </details>
              ))}
            </div>
          </section>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-28 lg:self-start">
          <dl className="grid grid-cols-2 gap-3">
            <Fact label="Eligibility" value={d.eligibility} />
            <Fact label="Participation" value={d.participation} />
            <Fact label="Team size" value={d.teamSize} />
            <Fact label="Venue" value={venues.length ? venues.join(", ") : null} />
            <Fact label="Prize" value={d.prize} />
            <Fact label="Registration deadline" value={d.deadline} />
          </dl>
          <div className="rounded-[1.5rem] border-[3px] border-ink bg-ice p-5">
            <p className="mono-label">Schedule · tentative</p>
            {slots.length ? (
              <ul className="mt-3 space-y-3">
                {slots.map((e) => (
                  <li key={e.id}>
                    <p className="font-bold">{e.title}</p>
                    <p className="text-sm text-ink/70">{fmtTime(e.start)} – {fmtTime(e.end)} · {e.venues.map(venueName).join(" & ")}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <Announce className="mt-3">Time slot to be announced</Announce>
            )}
            <Link href="/schedule" className="mono-label mt-4 inline-block underline">Full schedule →</Link>
          </div>
          <div className="rounded-[1.5rem] border-[3px] border-ink p-5" style={{ background: bg, color: fg }}>
            <p className="font-display text-3xl font-bold">Ready to play?</p>
            <div className="mt-4"><CapsuleLink href={`/register?segment=${s.slug}`} variant="yellow">Register</CapsuleLink></div>
          </div>
        </aside>
      </div>

      <section aria-labelledby="related" className="bg-ice px-4 py-20 md:px-8">
        <div className="mx-auto max-w-[1400px]">
          <h2 id="related" className="font-display text-5xl font-bold">You might also like</h2>
          <ul className="mt-8 grid gap-4 md:grid-cols-3">
            {related.map((r) => (
              <li key={r.slug}><SegmentCard s={{ ...r, size: "sm" }} index={segments.indexOf(r)} /></li>
            ))}
          </ul>
        </div>
      </section>
    </article>
  );
}
