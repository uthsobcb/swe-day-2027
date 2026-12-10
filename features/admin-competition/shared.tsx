"use client";

import type { ReactNode } from "react";
import type { Permission } from "@/types/platform";
import { useSession } from "@/hooks/use-service";
import { LoadingBlock, PermissionDenied } from "@/components/ui/app-kit";
import { accentHex } from "@/lib/accent";
import type { Accent } from "@/types";

/** Frontend-only gate. The backend must enforce the same permission. */
export function Gate({ perm, children }: { perm: Permission; children: ReactNode }) {
  const { hydrated, can, user } = useSession();
  if (!hydrated) return <LoadingBlock />;
  if (!can(perm) && user?.role !== "super_admin") return <PermissionDenied />;
  return <>{children}</>;
}

/** Coordinators only see segments in their scope. */
export function useSegmentScope() {
  const { user } = useSession();
  const scopes = user?.role === "coordinator" ? user.segmentScopes : [];
  return (slug: string) => scopes.length === 0 || scopes.includes(slug);
}

export function AccentDot({ accent, className = "size-3" }: { accent: Accent; className?: string }) {
  return <span aria-hidden className={`inline-block shrink-0 rounded-full border border-ink/20 ${className}`} style={{ background: accentHex[accent] }} />;
}

/** ISO → value for <input type="datetime-local"> in Asia/Dhaka (UTC+6, no DST). */
export const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() + 6 * 3600_000);
  return d.toISOString().slice(0, 16);
};
export const fromLocalInput = (v: string) => (v ? `${v}:00+06:00` : null);

export const awardLabels = ["Champion", "1st Runner-up", "2nd Runner-up", "Special mention"] as const;

/** For ConfirmDialog: resolve true on success, false (keep dialog open) on failure. */
export const keepOpenOnFail = (p: Promise<true | undefined>) => p.then((r) => r ?? false);
