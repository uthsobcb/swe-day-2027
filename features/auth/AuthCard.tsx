import type { ReactNode } from "react";

export function AuthHeading({ eyebrow, title, children }: { eyebrow: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-8">
      <p className="mono-label text-blue">{eyebrow}</p>
      <h1 className="font-display mt-2 text-4xl leading-none font-bold tracking-tight sm:text-5xl">{title}</h1>
      {children && <p className="mt-3 text-ink/65">{children}</p>}
    </div>
  );
}
