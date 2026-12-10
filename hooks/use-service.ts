"use client";

import { useCallback, useEffect, useState } from "react";
import { useDemoStore } from "@/stores/demo-store";
import { toast } from "@/components/ui/toast";
import type { Permission } from "@/types/platform";

/**
 * Read hook for service calls. Re-runs when deps change or when any demo mutation lands
 * (store version), so every screen sharing data stays in sync. Keeps stale data while refetching.
 */
export function useServiceQuery<T>(fn: () => Promise<T>, deps: readonly unknown[]) {
  const version = useDemoStore((s) => s.version);
  const hydrated = useDemoStore((s) => s.hydrated);
  const key = JSON.stringify(deps);
  const [state, setState] = useState<{ key: string | null; data?: T; error?: Error }>({ key: null });
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!hydrated) return;
    let alive = true;
    fn().then(
      (data) => alive && setState({ key, data }),
      (error: Error) => alive && setState((s) => ({ key, data: s.key === key ? s.data : undefined, error })),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version, hydrated, retry]);

  const fresh = state.key === key;
  return {
    data: fresh ? state.data : undefined,
    error: fresh ? state.error : undefined,
    loading: !fresh,
    reload: useCallback(() => setRetry((n) => n + 1), []),
  };
}

/** Wrap a mutation with pending state + toast feedback. Returns the result or undefined on error. */
export function useAction() {
  const [pending, setPending] = useState<string | null>(null);
  const run = useCallback(async <T,>(label: string, fn: () => Promise<T>, success?: string | ((r: T) => string)): Promise<T | undefined> => {
    setPending(label);
    try {
      const r = await fn();
      if (success) toast(typeof success === "function" ? success(r) : success, "success");
      return r;
    } catch (e) {
      toast((e as Error).message || "Something went wrong.", "error");
      return undefined;
    } finally {
      setPending(null);
    }
  }, []);
  return { run, pending };
}

/** Synchronous session view for shells and guards. FRONTEND ONLY — not a security boundary. */
export function useSession() {
  const hydrated = useDemoStore((s) => s.hydrated);
  const userId = useDemoStore((s) => s.session.userId);
  const users = useDemoStore((s) => s.db.users);
  const participants = useDemoStore((s) => s.db.participants);
  const roles = useDemoStore((s) => s.db.staffRoles);
  const user = users.find((u) => u.id === userId) ?? null;
  const participant = user?.participantId ? participants.find((p) => p.id === user.participantId) ?? null : null;
  const permissions: Permission[] = roles.find((r) => r.id === user?.staffRoleId)?.permissions ?? [];
  return { hydrated, user, participant, permissions, can: (p: Permission) => permissions.includes(p) };
}
