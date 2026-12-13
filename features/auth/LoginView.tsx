"use client";
import { DEMO_MODE } from "@/lib/demo-mode";

import { useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { LogIn } from "lucide-react";
import { api } from "@/services";
import { personas, roleHome, roleLabel } from "@/config";
import { useDemoStore } from "@/stores/demo-store";
import { Avatar, Button, DemoBanner, Field, inputCls } from "@/components/ui/app-kit";
import { toast } from "@/components/ui/toast";
import type { Role } from "@/types/platform";
import { AuthHeading } from "./AuthCard";
import { refreshSession } from "@/services/http";

const GOOGLE_ERRORS: Record<string, string> = {
  google_no_account: "No account uses that Google email. Register first, or log in with your password.",
  google_unverified: "Google hasn't verified that email address.",
  google_disabled: "This account is suspended. Contact the organizers.",
  AccessDenied: "Google sign-in was cancelled or refused.",
};

/** Only follow same-origin relative paths after login. */
const safeNext = (n: string | null) => (n && n.startsWith("/") && !n.startsWith("//") ? n : null);

export function LoginView() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const users = useDemoStore((s) => s.db.users);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(() => GOOGLE_ERRORS[params.get("error") ?? ""] ?? null);
  const [busy, setBusy] = useState<string | null>(null);
  const [google, setGoogle] = useState(false);

  useEffect(() => {
    if (DEMO_MODE) return;
    fetch("/api/auth/providers").then((r) => r.json()).then((p: Record<string, unknown>) => setGoogle(!!p.google), () => {});
    // Back from Google: load the session and route by role.
    if (params.get("via") === "google")
      refreshSession().then((s) => s && (toast(`Signed in as ${s.user.name}`, "success"), router.replace(next ?? roleHome[s.user.role])), () => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = (role: Role, name: string) => {
    toast(`Signed in as ${name}`, "success");
    router.push(next ?? roleHome[role]);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError("Enter the email you registered with.");
    setBusy("form");
    try {
      const s = await api.login(email, password);
      finish(s.user.role, s.user.name);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const demo = async (userId: string) => {
    setBusy(userId);
    try {
      const s = await api.switchDemoUser(userId);
      finish(s.user.role, s.user.name);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <AuthHeading eyebrow="Welcome back" title="Log in.">Open your ticket, teams and submissions.</AuthHeading>
      <DemoBanner className="mb-6">Demo sign-in only. Not real authentication: any password works for the fictional demo accounts below.</DemoBanner>

      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Email" htmlFor="email" required>
          <input id="email" type="email" autoComplete="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!error || undefined} aria-describedby={error ? "login-error" : undefined} />
        </Field>
        <Field label="Password" htmlFor="password" required>
          <input id="password" type="password" autoComplete="current-password" className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <p className="-mt-2 text-right"><Link href="/forgot-password" className="text-xs font-semibold text-blue underline">Forgot password?</Link></p>
        {error && <p id="login-error" role="alert" className="rounded-xl bg-coral/25 px-3 py-2 text-sm font-semibold text-[#8a1c14]">{error}</p>}
        <Button type="submit" className="w-full" size="lg" loading={busy === "form"} icon={<LogIn className="size-4" />}>Log in</Button>
      </form>
      {google && (
        <Button
          variant="secondary"
          className="mt-3 w-full"
          size="lg"
          loading={busy === "google"}
          onClick={() => { setBusy("google"); void signIn("google", { redirectTo: `/login?via=google${next ? `&next=${encodeURIComponent(next)}` : ""}` }); }}
        >
          Continue with Google
        </Button>
      )}
      <p className="mt-4 text-center text-sm text-ink/65">New here? <Link href="/register" className="font-semibold text-blue underline">Create an account</Link></p>

      {DEMO_MODE && <section aria-labelledby="demo-accounts" className="mt-10">
        <h2 id="demo-accounts" className="mono-label text-ink/60">Demo accounts · one click</h2>
        <ul className="mt-3 grid gap-2">
          {personas.map((p) => {
            const u = users.find((x) => x.id === p.userId);
            if (!u) return null;
            return (
              <li key={p.userId}>
                <button onClick={() => demo(u.id)} disabled={!!busy} className="flex w-full items-center gap-3 rounded-2xl border border-ink/15 bg-white p-3 text-left transition-colors hover:border-ink disabled:opacity-60">
                  <Avatar name={u.name} size={34} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold">{roleLabel[p.role]} <span className="font-normal text-ink/55">· {u.name}</span></span>
                    <span className="block truncate text-xs text-ink/55">{p.blurb}</span>
                  </span>
                  {busy === u.id && <span className="text-xs text-ink/55">Signing in…</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </section>}
    </>
  );
}
