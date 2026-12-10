"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, MailCheck } from "lucide-react";
import { api } from "@/services";
import { DEMO_VERIFICATION_CODE } from "@/config";
import { useSession } from "@/hooks/use-service";
import { Button, DemoBanner, LoadingBlock, Notice } from "@/components/ui/app-kit";
import { toast } from "@/components/ui/toast";
import { AuthHeading } from "./AuthCard";

const LEN = 6;

export function VerifyEmailView() {
  const router = useRouter();
  const { hydrated, user, participant } = useSession();
  const [digits, setDigits] = useState<string[]>(Array(LEN).fill(""));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  if (!hydrated) return <LoadingBlock rows={3} />;
  if (!user || !participant)
    return (
      <>
        <AuthHeading eyebrow="Verify email" title="Log in first.">Sign in to the participant account you want to verify.</AuthHeading>
        <Button href="/login?next=/verify-email">Log in</Button>
      </>
    );
  if (participant.emailVerified)
    return (
      <>
        <AuthHeading eyebrow="Verify email" title={<>All set <CheckCircle2 className="inline size-9 text-[#2e7d32]" /></>}>{participant.email} is verified.</AuthHeading>
        <Button href="/portal">Go to my dashboard</Button>
      </>
    );

  const code = digits.join("");
  const set = (i: number, val: string) => {
    const clean = val.replace(/\D/g, "");
    if (clean.length > 1) {
      // paste
      const arr = clean.slice(0, LEN).split("");
      setDigits(Array.from({ length: LEN }, (_, k) => arr[k] ?? ""));
      refs.current[Math.min(arr.length, LEN - 1)]?.focus();
      return;
    }
    setDigits((d) => d.map((x, k) => (k === i ? clean : x)));
    if (clean && i < LEN - 1) refs.current[i + 1]?.focus();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length < LEN) return setError("Enter all 6 digits.");
    setBusy(true);
    setError(null);
    try {
      await api.verifyEmail(code);
      toast("Email verified", "success");
      router.push("/portal");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <AuthHeading eyebrow="Verify email" title="Check your inbox.">We sent a 6-digit code to <strong>{participant.email}</strong>.</AuthHeading>
      <Notice tone="warning" title="Demo: no email is sent" className="mb-6">
        Use the demo code <code className="rounded bg-ink/10 px-1.5 font-mono font-bold">{DEMO_VERIFICATION_CODE}</code>.
      </Notice>
      <form onSubmit={submit} noValidate>
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Verification code</legend>
          <div className="flex gap-2">
            {digits.map((d, i) => (
              <input
                key={i}
                ref={(el) => void (refs.current[i] = el)}
                inputMode="numeric"
                autoComplete={i === 0 ? "one-time-code" : "off"}
                aria-label={`Digit ${i + 1}`}
                aria-invalid={!!error || undefined}
                value={d}
                onChange={(e) => set(i, e.target.value)}
                onKeyDown={(e) => e.key === "Backspace" && !d && i > 0 && refs.current[i - 1]?.focus()}
                className="font-display h-14 w-full min-w-0 rounded-xl border-2 border-ink/25 bg-white text-center text-2xl font-bold focus:border-blue focus:outline-none"
              />
            ))}
          </div>
        </fieldset>
        {error && <p role="alert" className="mt-3 text-sm font-semibold text-[#b3261e]">{error}</p>}
        <Button type="submit" size="lg" className="mt-6 w-full" loading={busy} icon={<MailCheck className="size-4" />}>Verify email</Button>
      </form>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-sm">
        <button
          disabled={cooldown > 0}
          onClick={() => { setCooldown(30); toast("Demo: a new code would be emailed now", "info"); }}
          className="font-semibold text-blue underline disabled:text-ink/45 disabled:no-underline"
        >
          {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
        </button>
        <Link href="/portal" className="text-ink/60 underline">Do this later</Link>
      </div>
      <DemoBanner className="mt-8" />
    </>
  );
}
