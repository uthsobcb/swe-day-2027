import { Announce } from "@/components/ui/primitives";

export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="px-4 pt-36 pb-24 md:px-8">
      <div className="mx-auto max-w-3xl">
        <Announce className="text-blue">Draft · pending organizing committee approval</Announce>
        <h1 className="font-display mt-6 text-[length:var(--text-huge)] leading-[0.9] font-bold">{title}</h1>
        <div className="mt-10 space-y-4 text-lg leading-relaxed text-ink/80 [&_h2]:font-display [&_h2]:pt-6 [&_h2]:text-3xl [&_h2]:font-bold [&_h2]:text-ink">{children}</div>
      </div>
    </div>
  );
}
