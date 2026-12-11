"use client";
import { DEMO_MODE } from "@/lib/demo-mode";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, LinkIcon, MailQuestion } from "lucide-react";
import { api } from "@/services";
import { Button, DemoBanner, Field, Notice, inputCls } from "@/components/ui/app-kit";
import { StrengthMeter, checkPassword } from "@/features/portal-core/password";
import { AuthHeading } from "./AuthCard";

export function ForgotPasswordView() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError("Enter a valid email address.");
    setError(null);
    setBusy(true);
    try {
      await api.requestPasswordReset(email);
      setSent(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (sent)
    return (
      <>
        <AuthHeading eyebrow="Check your email" title="Link on its way.">
          If an account exists for <strong>{email}</strong>, we&apos;ve sent a link to reset your password. It expires after a short time.
        </AuthHeading>
        {DEMO_MODE && <Notice tone="warning" title="Demo: no email is sent" action={<Button size="sm" variant="secondary" href="/reset-password?token=demo-reset" icon={<LinkIcon className="size-4" />}>Open demo link</Button>}>
          Use the demo link to continue the flow.
        </Notice>}
        <p className="mt-6 text-sm"><Link href="/login" className="font-semibold text-blue underline">Back to log in</Link></p>
      </>
    );

  return (
    <>
      <AuthHeading eyebrow="Forgot password" title="Reset it.">Enter the email you registered with and we&apos;ll send you a reset link.</AuthHeading>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Email" htmlFor="fp-email" error={error} required>
          <input id="fp-email" type="email" autoComplete="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!error || undefined} aria-describedby={error ? "fp-email-error" : undefined} />
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={busy} icon={<MailQuestion className="size-4" />}>Send reset link</Button>
      </form>
      <p className="mt-6 text-center text-sm"><Link href="/login" className="font-semibold text-blue underline">Back to log in</Link></p>
      <DemoBanner className="mt-8" />
    </>
  );
}

/** Reset password (?token=) or activate a staff invitation (?invite=). Both simulated. */
export function ResetPasswordView({ mode }: { mode: "reset" | "activate" }) {
  const params = useSearchParams();
  // Live links carry ?token=; the demo staff invitation uses ?invite=.
  const token = params.get("token") ?? (mode === "activate" ? params.get("invite") : null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const activate = mode === "activate";

  if (!token)
    return (
      <>
        <AuthHeading eyebrow={activate ? "Activation" : "Reset password"} title="Link invalid or expired.">
          {activate ? "This invitation link is missing or has expired. Ask an administrator to send a new invitation." : "This reset link is missing or has expired. Request a new one."}
        </AuthHeading>
        {activate ? <Button href="/login">Go to log in</Button> : <Button href="/forgot-password">Request a new link</Button>}
        {activate && DEMO_MODE && (
          <Notice className="mt-6" tone="warning" title="Demo" action={<Button size="sm" variant="secondary" href="/activate?invite=demo-staff-invite">Open demo invitation</Button>}>
            Try the activation flow with a demo invitation.
          </Notice>
        )}
      </>
    );

  if (done)
    return (
      <>
        <AuthHeading eyebrow={activate ? "Activated" : "Password updated"} title={<>{activate ? "You're set up." : "All done."} <CheckCircle2 className="inline size-9 text-[#2e7d32]" /></>}>
          {activate ? `Your account is active${DEMO_MODE ? " (demo)" : ""}. Log in to continue.` : `Your password was changed${DEMO_MODE ? " (demo)" : ""}. Log in with your new password.`}
        </AuthHeading>
        <Button href="/login" size="lg">Log in</Button>
      </>
    );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const issue = checkPassword(password, confirm);
    if (issue) return setErrors({ [issue.field]: issue.message });
    setErrors({});
    setBusy(true);
    try {
      await api.resetPassword(token, password);
      setPassword("");
      setConfirm("");
      setDone(true);
    } catch (err) {
      setErrors({ form: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <AuthHeading eyebrow={activate ? "Staff invitation" : "Reset password"} title={activate ? "Activate your account." : "Choose a new password."}>
        {activate ? "Set a password to activate your SWE-DAY 2027 account." : "Pick something you haven't used elsewhere."}
      </AuthHeading>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="New password" htmlFor="np" error={errors.password} required>
          <input id="np" type="password" autoComplete="new-password" className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!errors.password || undefined} aria-describedby={errors.password ? "np-error" : undefined} />
        </Field>
        <StrengthMeter password={password} />
        <Field label="Confirm password" htmlFor="cp" error={errors.confirm} required>
          <input id="cp" type="password" autoComplete="new-password" className={inputCls} value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={!!errors.confirm || undefined} aria-describedby={errors.confirm ? "cp-error" : undefined} />
        </Field>
        {errors.form && <p role="alert" className="text-sm font-semibold text-[#b3261e]">{errors.form}</p>}
        <Button type="submit" size="lg" className="w-full" loading={busy}>{activate ? "Activate account" : "Update password"}</Button>
      </form>
      <DemoBanner className="mt-8">Demo: passwords are checked and discarded. Nothing is stored.</DemoBanner>
    </>
  );
}
