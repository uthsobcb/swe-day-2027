import type { Aggregation, Evaluation, Rubric, ScheduleActivity, TieRule } from "@/types/platform";

/* ───────── Formatting ───────── */
const dhaka = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", ...opts });
export const fmtDate = (iso?: string | null) => (iso ? dhaka({ day: "numeric", month: "short", year: "numeric" }).format(new Date(iso)) : "—");
export const fmtDateTime = (iso?: string | null) => (iso ? dhaka({ day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso)) : "—");
export const fmtTimeOnly = (iso?: string | null) => (iso ? dhaka({ hour: "numeric", minute: "2-digit" }).format(new Date(iso)) : "—");
export const fmtBDT = (n: number) => `৳${n.toLocaleString("en-US")}`;
export const fmtBytes = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
export function timeAgo(iso: string, now = Date.now()) {
  const s = Math.round((now - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
export const initials = (name: string) =>
  name.replace(/^(Dr\.|Prof\.)\s+/i, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
export const titleCase = (s: string) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/* ───────── CSV ───────── */
const esc = (v: unknown) => {
  const s = v == null ? "" : Array.isArray(v) ? v.join("; ") : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCSV = (rows: Record<string, unknown>[], columns?: string[]) => {
  const cols = columns ?? Object.keys(rows[0] ?? {});
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
};
export function downloadFile(name: string, content: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ───────── Schedule conflicts ───────── */
export const toMinutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};
const overlaps = (a: { start: string; end: string }, b: { start: string; end: string }) => toMinutes(a.start) < toMinutes(b.end) && toMinutes(b.start) < toMinutes(a.end);

/** Pairs of activities that overlap in time (any venue). Used for a participant's personal schedule. */
export function timeConflicts<T extends { id: string; start: string; end: string }>(items: T[]) {
  const out: [T, T][] = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) if (overlaps(items[i], items[j])) out.push([items[i], items[j]]);
  return out;
}
/** Overlaps inside the same venue. Reported to organizers, never auto-resolved. */
export function venueConflicts(items: ScheduleActivity[]) {
  return timeConflicts(items).filter(([a, b]) => a.venues.some((v) => b.venues.includes(v)));
}

/* ───────── Scoring & results ───────── */
/** Weighted percentage (0–100) for one evaluation under a rubric. */
export function evaluationScore(ev: Pick<Evaluation, "scores">, rubric: Pick<Rubric, "criteria">) {
  const totalWeight = rubric.criteria.reduce((s, c) => s + c.weight, 0) || 1;
  return rubric.criteria.reduce((s, c) => s + ((ev.scores[c.id] ?? 0) / c.maxScore) * c.weight, 0) * (100 / totalWeight);
}
export const rawTotal = (ev: Pick<Evaluation, "scores">) => Object.values(ev.scores).reduce((s, v) => s + v, 0);

export function aggregate(scores: { weighted: number; raw: number }[], mode: Aggregation) {
  if (!scores.length) return null;
  if (mode === "sum") return scores.reduce((s, x) => s + x.raw, 0);
  if (mode === "mean") return scores.reduce((s, x) => s + x.raw, 0) / scores.length;
  return scores.reduce((s, x) => s + x.weighted, 0) / scores.length;
}

/** Rank by score desc. shared_rank: ties share a rank (1,1,3). highest_max_criterion: tiebreak value desc. */
export function rankItems<T extends { score: number | null; tiebreak?: number }>(items: T[], rule: TieRule): (T & { rank: number | null })[] {
  const scored = items.filter((i) => i.score != null).sort((a, b) => b.score! - a.score! || (rule === "highest_max_criterion" ? (b.tiebreak ?? 0) - (a.tiebreak ?? 0) : 0));
  const ranked = scored.map((item, idx) => {
    const prev = scored[idx - 1];
    const tied = prev && prev.score === item.score && (rule === "shared_rank" || prev.tiebreak === item.tiebreak);
    return { item, idx, tied };
  });
  const out: (T & { rank: number | null })[] = [];
  ranked.forEach(({ item, idx, tied }) => out.push({ ...item, rank: tied ? out[idx - 1].rank : idx + 1 }));
  return [...out, ...items.filter((i) => i.score == null).map((i) => ({ ...i, rank: null }))];
}

export const round1 = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10);
