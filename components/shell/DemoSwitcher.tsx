"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FlaskConical, RotateCcw, WifiOff, Zap } from "lucide-react";
import { personas, roleHome, roleLabel } from "@/config";
import { useDemoStore, resetDemo } from "@/stores/demo-store";
import { useSession } from "@/hooks/use-service";
import { Avatar, Button, ConfirmButton, Modal } from "@/components/ui/app-kit";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/accent";

/**
 * DEMO-ONLY role switcher + failure simulation. Not authentication or authorization.
 */
export function DemoSwitcher({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { user } = useSession();
  const users = useDemoStore((s) => s.db.users);
  const settings = useDemoStore((s) => s.settings);
  const set = (patch: Partial<typeof settings>) => useDemoStore.setState((s) => ({ settings: { ...s.settings, ...patch } }));

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={cn("flex items-center gap-2 rounded-full border-2 border-dashed border-ink/40 bg-yellow px-3 py-1.5 text-xs font-bold hover:border-ink print:hidden", className)}
        aria-haspopup="dialog"
      >
        <FlaskConical className="size-3.5" aria-hidden />
        <span className="hidden sm:inline">Demo:</span> {user ? roleLabel[user.role] : "Signed out"}
        {settings.offline && <WifiOff className="size-3.5 text-[#b3261e]" aria-label="Offline simulation on" />}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Demo controls" description="Switch between fictional accounts and simulate failures. This is not real authentication — hiding buttons is not a security boundary." size="lg">
        <h3 className="mono-label text-ink/60">View as</h3>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {personas.map((p) => {
            const u = users.find((x) => x.id === p.userId);
            if (!u) return null;
            const on = user?.id === u.id;
            return (
              <li key={p.userId}>
                <button
                  onClick={() => {
                    useDemoStore.setState({ session: { userId: u.id } });
                    setOpen(false);
                    toast(`Now viewing as ${u.name} (${roleLabel[p.role]})`, "info");
                    router.push(roleHome[p.role]);
                  }}
                  aria-pressed={on}
                  className={cn("flex w-full items-start gap-3 rounded-2xl border p-3 text-left transition-colors", on ? "border-ink bg-yellow/40" : "border-ink/15 bg-white hover:border-ink/40")}
                >
                  <Avatar name={u.name} size={36} />
                  <span className="min-w-0">
                    <span className="block text-sm font-bold">{roleLabel[p.role]}</span>
                    <span className="block truncate text-xs text-ink/65">{u.name}</span>
                    <span className="mt-0.5 block text-xs text-ink/50">{p.blurb}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <h3 className="mono-label mt-6 text-ink/60">Simulate</h3>
        <div className="mt-2 space-y-2">
          <label className="flex items-center justify-between gap-3 rounded-2xl border border-ink/15 bg-white px-4 py-3 text-sm">
            <span><strong className="flex items-center gap-1.5"><WifiOff className="size-4" /> Network unavailable</strong><span className="text-ink/60">Every request fails until switched off.</span></span>
            <input type="checkbox" className="size-5 accent-blue" checked={settings.offline} onChange={(e) => set({ offline: e.target.checked })} />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-2xl border border-ink/15 bg-white px-4 py-3 text-sm">
            <span><strong className="flex items-center gap-1.5"><Zap className="size-4" /> Fail the next save</strong><span className="text-ink/60">The next mutation is rejected once.</span></span>
            <input type="checkbox" className="size-5 accent-blue" checked={settings.failNext} onChange={(e) => set({ failNext: e.target.checked })} />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-2xl border border-ink/15 bg-white px-4 py-3 text-sm">
            <span><strong>Latency</strong> <span className="text-ink/60">{settings.latencyMs} ms</span></span>
            <input type="range" min={0} max={2000} step={50} value={settings.latencyMs} onChange={(e) => set({ latencyMs: Number(e.target.value) })} aria-label="Simulated latency in milliseconds" className="w-40 accent-blue" />
          </label>
        </div>
        <div className="mt-6 flex flex-wrap justify-between gap-2">
          <Button variant="secondary" size="sm" onClick={() => { useDemoStore.setState({ session: { userId: null } }); setOpen(false); router.push("/login"); }}>Sign out</Button>
          <ConfirmButton
            variant="danger"
            size="sm"
            icon={<RotateCcw className="size-4" />}
            confirm={{ title: "Reset demo data?", description: "All demo changes (registrations, teams, submissions, check-ins) return to the fictional seed. Only this browser is affected.", confirmLabel: "Reset demo", tone: "danger" }}
            onConfirm={() => { resetDemo(); toast("Demo data reset", "success"); setOpen(false); }}
          >
            Reset demo data
          </ConfirmButton>
        </div>
      </Modal>
    </>
  );
}
