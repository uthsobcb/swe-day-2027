"use client";

import { create } from "zustand";
import { CheckCircle2, AlertTriangle, Info, X } from "lucide-react";

type Toast = { id: number; message: string; tone: "success" | "error" | "info" };
const useToasts = create<{ items: Toast[] }>(() => ({ items: [] }));
let n = 0;

export function toast(message: string, tone: Toast["tone"] = "info") {
  const id = ++n;
  useToasts.setState((s) => ({ items: [...s.items.slice(-3), { id, message, tone }] }));
  setTimeout(() => dismiss(id), tone === "error" ? 7000 : 4000);
}
const dismiss = (id: number) => useToasts.setState((s) => ({ items: s.items.filter((t) => t.id !== id) }));

const icon = { success: CheckCircle2, error: AlertTriangle, info: Info };
const tones = { success: "bg-lime", error: "bg-coral", info: "bg-ice" };

export function Toaster() {
  const items = useToasts((s) => s.items);
  return (
    <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-3 bottom-20 z-[120] flex flex-col items-center gap-2 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:items-end print:hidden">
      {items.map((t) => {
        const I = icon[t.tone];
        return (
          <div key={t.id} className={`enter-fade pointer-events-auto flex max-w-sm items-start gap-3 rounded-2xl border-2 border-ink px-4 py-3 text-sm font-semibold shadow-[var(--shadow-hard-sm)] ${tones[t.tone]}`}>
            <I className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="flex-1">{t.message}</span>
            <button onClick={() => dismiss(t.id)} aria-label="Dismiss notification" className="-m-1 rounded p-1 hover:bg-ink/10">
              <X className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
