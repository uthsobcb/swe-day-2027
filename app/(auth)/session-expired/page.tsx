import type { Metadata } from "next";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/app-kit";
import { AuthHeading } from "@/features/auth/AuthCard";

export const metadata: Metadata = { title: "Session expired" };
export default function Page() {
  return (
    <>
      <div className="mb-6 grid size-14 place-items-center rounded-2xl border-2 border-ink bg-yellow shadow-[var(--shadow-hard-sm)]"><Clock className="size-6" aria-hidden /></div>
      <AuthHeading eyebrow="Session expired" title="You were signed out.">For your security, sessions end after a period of inactivity. Log in again to pick up where you left off. Your saved drafts are safe.</AuthHeading>
      <div className="flex flex-wrap gap-2">
        <Button href="/login" size="lg">Log in again</Button>
        <Button href="/" size="lg" variant="secondary">Back to site</Button>
      </div>
    </>
  );
}
