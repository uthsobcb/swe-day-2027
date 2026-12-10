import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { DemoStoreHydrator } from "@/components/ui/app-kit";
import { Toaster } from "@/components/ui/toast";
import { Logo } from "@/components/ui/primitives";
import { Sparkle, Star } from "@/components/illustrations/doodles";
import { event } from "@/config/event";

export const metadata: Metadata = { robots: { index: false } };

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-svh bg-paper lg:grid-cols-[0.9fr_1.1fr]">
      <DemoStoreHydrator />
      <aside className="grain relative hidden overflow-hidden bg-blue p-12 text-paper lg:sticky lg:top-0 lg:flex lg:h-svh lg:flex-col" data-theme="dark">
        <Link href="/" className="w-fit rounded-2xl bg-paper px-3 py-2"><Logo className="w-20" /></Link>
        <div className="mt-auto">
          <p className="mono-label">{event.organizer.department}</p>
          <p className="font-display mt-4 text-[clamp(3rem,5.5vw,5.5rem)] leading-[0.85] font-bold">
            YOUR<br />FESTIVAL<br /><span className="text-yellow">HQ.</span>
          </p>
          <p className="mt-6 max-w-sm text-paper/80">Tickets, teams, submissions and results for SWE-DAY 2027, all in one place.</p>
        </div>
        <Star className="absolute top-24 right-16 w-24 animate-spin-slow" />
        <Sparkle className="absolute right-1/3 bottom-1/3 w-12 animate-float" />
      </aside>
      <div className="flex flex-col px-4 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2 rounded-full px-2 py-1 text-sm font-semibold text-ink/70 hover:text-ink"><ArrowLeft className="size-4" /> Back to site</Link>
          <Link href="/" className="lg:hidden" aria-label="SWE-DAY 2027 home"><Logo className="w-14" /></Link>
        </div>
        <main id="main" className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">{children}</main>
      </div>
      <Toaster />
    </div>
  );
}
