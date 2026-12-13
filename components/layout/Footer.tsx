import Link from "next/link";
import { event } from "@/config/event";
import { footerLinks } from "@/config/navigation";
import { segments } from "@/config/segments";
import { Announce, Logo } from "@/components/ui/primitives";
import { Ring, Star } from "@/components/illustrations/doodles";

export function Footer() {
  const c = event.contact;
  return (
    <footer data-theme="dark" className="on-dark relative overflow-hidden bg-navy px-4 pt-20 pb-6 text-paper md:px-8">
      <Ring className="absolute right-[38%] bottom-40 w-40 animate-spin-slow opacity-30" stroke="#FAFAF5" />
      <div className="relative mx-auto max-w-[1400px]">
        <div className="grid gap-12 md:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <div className="inline-block rounded-2xl bg-paper p-3">
              <Logo className="w-28" />
            </div>
            <p className="font-display mt-6 text-3xl font-bold">SWE-DAY 2027</p>
            <p className="mt-2 text-paper/70">
              {event.organizer.department}
              <br />
              {event.organizer.university}
            </p>
            <p className="mt-4 text-paper/70">{event.taglines.secondary}</p>
          </div>

          <nav aria-label="Footer">
            <p className="mono-label text-yellow">Explore</p>
            <ul className="mt-4 space-y-2">
              {footerLinks.map((l) => (
                <li key={l.href}><Link href={l.href} className="hover:text-yellow hover:underline">{l.label}</Link></li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Event segments">
            <p className="mono-label text-yellow">Segments</p>
            <ul className="mt-4 grid gap-2 text-sm">
              {segments.map((s) => (
                <li key={s.slug}><Link href={`/segments/${s.slug}`} className="hover:text-yellow hover:underline">{s.name}</Link></li>
              ))}
            </ul>
          </nav>

          <div>
            <p className="mono-label text-yellow">Contact & social</p>
            <ul className="mt-4 space-y-2 text-sm">
              {c.email && <li><a href={`mailto:${c.email}`} className="hover:text-yellow">{c.email}</a></li>}
              {c.phone && <li><a href={`tel:${c.phone}`} className="hover:text-yellow">{c.phone}</a></li>}
              {event.socials.map((s) => (
                <li key={s.href}><a href={s.href} target="_blank" rel="noopener noreferrer" className="hover:text-yellow">{s.label}</a></li>
              ))}
            </ul>
            {!c.email && !c.phone && event.socials.length === 0 && <Announce className="mt-2 text-paper/80">Official channels coming soon</Announce>}
            <Link href="/register" className="font-display mt-8 inline-flex h-12 items-center rounded-full border-[2.5px] border-ink bg-yellow px-5 font-bold text-ink">
              Register now
            </Link>
          </div>
        </div>

        <p aria-hidden className="font-display text-outline pointer-events-none relative mt-16 text-[clamp(4rem,21vw,22rem)] leading-[0.8] font-bold whitespace-nowrap select-none [--stroke:rgb(250_250_245/0.35)]">
          SWE-DAY<Star className="ml-2 inline-block w-[0.4em] animate-spin-slow align-top" />
        </p>

        <div className="mt-6 flex flex-col justify-between gap-3 border-t border-paper/20 pt-6 text-sm text-paper/60 md:flex-row">
          <p>© {event.year} {event.organizer.department}, {event.organizer.university}.</p>
          <div className="flex flex-wrap items-center gap-5">
            <a
              href="https://uthsob.dev"
              target="_blank"
              rel="noopener"
              className="font-display inline-flex -rotate-2 items-center gap-2 rounded-full border-[2.5px] border-ink bg-yellow px-4 py-1.5 font-bold text-ink shadow-[3px_3px_0_0_var(--color-paper)] transition hover:-translate-y-0.5 hover:rotate-0 hover:shadow-[5px_5px_0_0_var(--color-paper)] motion-reduce:transition-none"
            >
              <Star fill2="#B9F568" className="w-4 animate-spin-slow motion-reduce:animate-none" />
              <span>Crafted by <span className="underline decoration-2 underline-offset-2">Uthsob Chakraborty</span></span>
              <span aria-hidden>↗</span>
            </a>
            <Link href="/privacy" className="hover:text-yellow">Privacy policy</Link>
            <Link href="/terms" className="hover:text-yellow">Terms & conditions</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
