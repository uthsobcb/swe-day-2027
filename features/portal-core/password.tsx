"use client";

import { cn } from "@/lib/accent";

/** 0–4 heuristic. Guidance only; the backend owns password policy. */
export function passwordScore(p: string) {
  if (!p) return 0;
  let s = 0;
  if (p.length >= 8) s++;
  if (p.length >= 12) s++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++;
  if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) s++;
  return p.length < 8 ? Math.min(s, 1) : s;
}
const labels = ["Too short", "Weak", "Fair", "Good", "Strong"];
const colors = ["bg-coral", "bg-coral", "bg-yellow", "bg-lime", "bg-lime"];

export function StrengthMeter({ password }: { password: string }) {
  const s = passwordScore(password);
  return (
    <div className="mt-2" aria-live="polite">
      <div className="flex gap-1" aria-hidden>
        {[0, 1, 2, 3].map((i) => <span key={i} className={cn("h-1.5 flex-1 rounded-full", i < s ? colors[s] : "bg-ink/10")} />)}
      </div>
      <p className="mt-1 text-xs text-ink/60">Strength: <strong>{password ? labels[s] : "—"}</strong>. Use 8+ characters; mix case, numbers and symbols.</p>
    </div>
  );
}

/** Returns an error message or null. */
export function checkPassword(p: string, confirm: string) {
  if (p.length < 8) return { field: "password" as const, message: "Use at least 8 characters." };
  if (p !== confirm) return { field: "confirm" as const, message: "Passwords don't match." };
  return null;
}
