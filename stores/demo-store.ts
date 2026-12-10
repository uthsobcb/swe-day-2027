"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { DemoDB } from "@/types/platform";
import { createSeed } from "@/mocks/seed";

/**
 * In-browser DEMO database. Fictional records only, persisted to localStorage so demo
 * flows survive navigation and refresh. Never store real credentials or personal data here.
 * A real backend replaces this store behind services/ — UI never imports it directly.
 */
export type DemoSettings = {
  latencyMs: number;
  /** Simulate an outage: every service call rejects. */
  offline: boolean;
  /** Fail only the next mutation, to demo error states. */
  failNext: boolean;
};

type State = {
  db: DemoDB;
  version: number;
  session: { userId: string | null };
  settings: DemoSettings;
  /** Session-only, never persisted: local photo/file previews. */
  ephemeral: { photos: Record<string, string> };
  hydrated: boolean;
};

export const useDemoStore = create<State>()(
  persist(
    (): State => ({
      db: createSeed(),
      version: 0,
      session: { userId: "u-p-0001" },
      settings: { latencyMs: 350, offline: false, failNext: false },
      ephemeral: { photos: {} },
      hydrated: false,
    }),
    {
      name: "swe-day-2027-demo-v1",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ db: s.db, session: s.session, settings: s.settings }),
      skipHydration: true,
      version: 1,
    },
  ),
);

/** Apply a mutation to a cloned DB and bump the version so read hooks refetch. */
export function mutateDb(fn: (db: DemoDB) => void) {
  const next = structuredClone(useDemoStore.getState().db);
  fn(next);
  useDemoStore.setState((s) => ({ db: next, version: s.version + 1 }));
}

export function resetDemo() {
  useDemoStore.setState((s) => ({ db: createSeed(), version: s.version + 1, ephemeral: { photos: {} } }));
}
