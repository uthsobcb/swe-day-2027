"use client";

import { create } from "zustand";
import type { Session } from "@/services/contracts";

/**
 * Live-mode client state: the signed-in session (from /api/v1/auth/me, never trusted for
 * authorization, which the server enforces) and a version counter that makes read hooks
 * refetch after any successful mutation.
 */
export const useSessionStore = create<{ hydrated: boolean; version: number; session: Session | null }>(() => ({ hydrated: false, version: 0, session: null }));

export const bumpData = () => useSessionStore.setState((s) => ({ version: s.version + 1 }));
