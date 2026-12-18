import type { Registration } from "@/lib/registration";

/**
 * The unfinished registration form, kept in this browser only so people can come back to it.
 * Passwords and consents are never kept: they are given again each time.
 */
export const DRAFT_KEY = "swe-day-2027:registration-draft";
const MAX_AGE_MS = 7 * 24 * 3_600_000;
const NEVER_KEPT = ["password", "confirm", "terms", "privacy", "simulatePayment"] as const;
/** Resuming stops at the account step, where the password is typed again. */
const LAST_RESUMABLE_STEP = 3;

export function serializeDraft(values: Registration, step: number, now = Date.now()) {
  const kept: Partial<Registration> = { ...values };
  for (const k of NEVER_KEPT) delete kept[k];
  return JSON.stringify({ at: now, step, values: kept });
}

/** Null for a missing, expired or unreadable draft. Only known fields of the expected type are taken. */
export function parseDraft(raw: string | null, defaults: Registration, now = Date.now()): { values: Registration; step: number } | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as { at?: unknown; step?: unknown; values?: Record<string, unknown> };
    if (typeof d.at !== "number" || now - d.at > MAX_AGE_MS || !d.values) return null;
    const values: Record<string, unknown> = { ...defaults };
    for (const [k, def] of Object.entries(defaults)) {
      const got = d.values[k];
      if ((NEVER_KEPT as readonly string[]).includes(k)) continue;
      if (Array.isArray(def) ? Array.isArray(got) && got.every((x) => typeof x === "string") : typeof got === typeof def) values[k] = got;
    }
    const step = Number.isInteger(d.step) ? Math.min(Math.max(d.step as number, 0), LAST_RESUMABLE_STEP) : 0;
    return { values: values as Registration, step };
  } catch {
    return null;
  }
}
