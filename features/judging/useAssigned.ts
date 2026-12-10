"use client";

import { api } from "@/services";
import { useServiceQuery, useSession } from "@/hooks/use-service";

export function useAssigned() {
  const { user } = useSession();
  return useServiceQuery(() => (user ? api.getAssignedSubmissions(user.id) : Promise.resolve([])), [user?.id]);
}

export type EvalState = "not_started" | "draft" | "submitted" | "correction_requested";
export const evalState = (e: { status: string } | null): EvalState => (e ? (e.status as EvalState) : "not_started");
export const evalLabel: Record<EvalState, string> = { not_started: "Not started", draft: "In progress", submitted: "Submitted", correction_requested: "Correction requested" };
