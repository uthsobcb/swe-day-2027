import Image from "next/image";
import { event } from "@/config/event";
import { sponsors, sponsorTiers } from "@/config/sponsors";
import { Announce, CapsuleLink, Marker } from "@/components/ui/primitives";
import { MaskText } from "@/components/animations/motion-kit";

export function sponsorContactHref() {
  const c = event.contact.sponsorship ?? event.contact.email;
  if (!c) return null;
  return c.includes("@") && !c.startsWith("mailto:") ? `mailto:${c}` : c;
}

export function Sponsors({ headingLevel = 2 }: { headingLevel?: 1 | 2 }) {
  const tiers = sponsorTiers.map((t) => [t, sponsors.filter((s) => s.tier === t)] as const).filter(([, l]) => l.length);
  const contact = sponsorContactHref();
  const H = headingLevel === 1 ? "h1" : "h2";
  return (
    <section id="sponsors" aria-labelledby="sponsors-title" className="relative overflow-hidden bg-ice px-4 py-24 md:px-8 md:py-32">
      <div className="mx-auto max-w-[1400px]">
        <Marker n="10" className="text-blue">Sponsors & partners</Marker>
        <H id="sponsors-title" className="font-display mt-6 text-[length:var(--text-huge)] leading-[0.88] font-bold">
          <MaskText text="POWERED BY" /> <MaskText text="POSSIBILITY." className="text-blue" delay={0.1} />
        </H>

        {tiers.length ? (
          <div className="mt-14 space-y-12">
            {tiers.map(([tier, list]) => (
              <div key={tier}>
                <h3 className="mono-label border-b-[3px] border-ink pb-2">{tier}</h3>
                <ul className={`mt-6 grid gap-4 ${tier === "Title Sponsor" ? "grid-cols-1" : "grid-cols-2 md:grid-cols-4"}`}>
                  {list.map((s) => (
                    <li key={s.name}>
                      <a href={s.href} target="_blank" rel="noopener noreferrer" className="grid h-32 place-items-center rounded-2xl border-[3px] border-ink bg-paper p-6 grayscale transition hover:-translate-y-1 hover:shadow-hard hover:grayscale-0">
                        <Image src={s.logo} alt={s.name} width={220} height={90} className="max-h-16 w-auto object-contain" />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-14 grid gap-4 lg:grid-cols-[1.3fr_1fr]">
            <div className="relative overflow-hidden rounded-[2rem] border-[3px] border-dashed border-ink p-8">
              <p className="mono-label text-ink/60">Partner tiers</p>
              <ul className="mt-6 flex flex-wrap gap-2">
                {sponsorTiers.map((t, i) => (
                  <li key={t} className="font-display rounded-full border-[2.5px] border-ink bg-paper px-4 py-2 text-lg font-bold" style={{ rotate: `${[-2, 1, -1, 2, 0, -1.5, 1.5][i]}deg` }}>
                    {t}
                  </li>
                ))}
              </ul>
              <p className="mt-8 max-w-md text-ink/75">Confirmed sponsors and partners will appear here once they&apos;re announced.</p>
            </div>
            <div id="become-a-sponsor" className="flex flex-col justify-between gap-8 rounded-[2rem] border-[3px] border-ink bg-navy p-8 text-paper" data-theme="dark">
              <p className="font-display text-4xl leading-[0.95] font-bold">
                Put your brand in front of <span className="text-yellow">{event.plannedAttendance.toLocaleString("en-US")}</span> participants.
              </p>
              {contact ? <CapsuleLink href={contact}>Become a Sponsor</CapsuleLink> : <Announce>Sponsorship contact coming soon</Announce>}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
