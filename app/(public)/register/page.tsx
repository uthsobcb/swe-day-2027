import type { Metadata } from "next";
import { Suspense } from "react";
import { RegisterFlow } from "@/components/registration/RegisterFlow";
import { Sparkle, Star } from "@/components/illustrations/doodles";
import { event } from "@/config/event";
import { DemoStoreHydrator } from "@/components/ui/app-kit";
import { Toaster } from "@/components/ui/toast";

export const metadata: Metadata = { title: "Register", description: "Register for SWE-DAY 2027: create your account, pick your arenas and get your e-ticket.", alternates: { canonical: "/register" } };

async function Flow({ searchParams }: { searchParams: PageProps<"/register">["searchParams"] }) {
  const { segment } = await searchParams;
  return <RegisterFlow preselect={typeof segment === "string" ? segment : undefined} />;
}

export default function Page(props: PageProps<"/register">) {
  return (
    <div className="grid min-h-svh lg:grid-cols-[0.8fr_1.2fr]">
      <DemoStoreHydrator />
      <Toaster />
      <aside className="grain relative hidden overflow-hidden bg-blue p-10 pt-36 text-paper lg:block" data-theme="dark">
        <div className="sticky top-36">
          <p className="mono-label">Registration</p>
          <h1 className="font-display mt-4 text-[clamp(3.5rem,6vw,6rem)] leading-[0.85] font-bold">
            SAVE YOUR <span className="text-yellow">SPOT.</span>
          </h1>
          <p className="mt-6 max-w-sm text-paper/80">{event.taglines.primary} Five quick steps and you have an account, a portal and an e-ticket. Your answers are kept as you move between them.</p>
          <Star className="mt-16 w-24 animate-spin-slow" />
          <Sparkle className="absolute top-0 right-0 w-14 animate-float" />
        </div>
      </aside>
      <div className="bg-paper px-4 pt-28 pb-20 md:px-10 lg:pt-36">
        <h1 className="font-display mb-8 text-5xl leading-none font-bold lg:hidden">Save your <span className="text-blue">spot.</span></h1>
        <div className="mx-auto max-w-3xl">
          <Suspense fallback={<div className="h-96 animate-pulse rounded-[2rem] bg-ice" />}>
            <Flow searchParams={props.searchParams} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
