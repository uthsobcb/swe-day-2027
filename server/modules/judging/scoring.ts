/**
 * Pure scoring rules, shared by the evaluation and results services. No I/O.
 *
 * Precision: every stored or compared number is rounded to 2 decimals, half away from zero
 * (`round2`). Per evaluation:
 *   weighted = Σ_c (awarded_c / maximum_c) × weight_c        (weights add up to 100, so 0–100)
 *   raw      = Σ_c awarded_c
 * Per submission, over its submitted evaluations:
 *   weighted_mean = mean(weighted),  mean = mean(raw),  sum = Σ raw
 * then plus every manual adjustment. Each step is rounded to 2 decimals.
 */
import { z } from "zod";

export type Criterion = { criterionId: string; name: string; maximumPoints: number; weight: number; feedbackRequired: boolean; performanceLevels?: { label: string; points: number }[] };
export type Score = { criterionId: string; awardedPoints: number; feedback: string };
export type Aggregation = "mean" | "weighted_mean" | "sum";
export type TieRule = "shared_rank" | "highest_max_criterion";
type Problem = { path: string; message: string };

export const round2 = (n: number) => Math.sign(n) * Math.round((Math.abs(n) + Number.EPSILON) * 100) / 100;

export const criterionSchema = z.strictObject({
  criterionId: z.string().trim().regex(/^[a-z0-9_-]{1,40}$/i),
  name: z.string().trim().min(1).max(120),
  description: z.string().max(1000).default(""),
  maximumPoints: z.number().int().min(1).max(1000),
  weight: z.number().min(0).max(100).refine((w) => round2(w) === w, "Use at most two decimals."),
  scoringInstructions: z.string().max(2000).default(""),
  performanceLevels: z.array(z.strictObject({ label: z.string().trim().min(1).max(60), points: z.number().min(0).max(1000) })).max(10).default([]),
  feedbackRequired: z.boolean().default(false),
});
export const rubricDraftSchema = z
  .array(criterionSchema)
  .max(30)
  .refine((cs) => new Set(cs.map((c) => c.criterionId)).size === cs.length, "Criterion ids must be unique.")
  .refine((cs) => cs.every((c) => c.performanceLevels.every((l) => l.points <= c.maximumPoints)), "A performance level can't exceed the criterion's maximum.");

/** Why a rubric can't be published (empty = publishable). */
export function rubricProblems(criteria: Criterion[]): Problem[] {
  if (!criteria.length) return [{ path: "criteria", message: "Add at least one criterion." }];
  const total = round2(criteria.reduce((s, c) => s + c.weight, 0));
  return total === 100 ? [] : [{ path: "criteria", message: `Weights must add up to 100% (currently ${total}%).` }];
}

/** Validates scores against the rubric. Drafts may leave criteria blank; submitting may not. */
export function scoreProblems(criteria: Criterion[], scores: Score[], opts: { complete: boolean }): Problem[] {
  const out: Problem[] = [];
  const byId = new Map(criteria.map((c) => [c.criterionId, c]));
  const seen = new Set<string>();
  for (const s of scores) {
    const c = byId.get(s.criterionId);
    if (!c) out.push({ path: s.criterionId, message: "Not in this rubric." });
    else if (seen.has(s.criterionId)) out.push({ path: s.criterionId, message: "Scored twice." });
    else if (!Number.isFinite(s.awardedPoints) || s.awardedPoints < 0 || s.awardedPoints > c.maximumPoints) out.push({ path: s.criterionId, message: `"${c.name}" must be between 0 and ${c.maximumPoints}.` });
    else if (round2(s.awardedPoints) !== s.awardedPoints) out.push({ path: s.criterionId, message: "Use at most two decimals." });
    seen.add(s.criterionId);
  }
  if (opts.complete) {
    for (const c of criteria) {
      const s = scores.find((x) => x.criterionId === c.criterionId);
      if (!s) out.push({ path: c.criterionId, message: `Score "${c.name}" before submitting.` });
      else if (c.feedbackRequired && !s.feedback.trim()) out.push({ path: c.criterionId, message: `"${c.name}" needs written feedback.` });
    }
  }
  return out;
}

export function evaluationTotals(criteria: Criterion[], scores: Score[]) {
  const pts = new Map(scores.map((s) => [s.criterionId, s.awardedPoints]));
  return {
    weighted: round2(criteria.reduce((sum, c) => sum + ((pts.get(c.criterionId) ?? 0) / c.maximumPoints) * c.weight, 0)),
    raw: round2(criteria.reduce((sum, c) => sum + (pts.get(c.criterionId) ?? 0), 0)),
  };
}

export function aggregateTotals(evals: { weighted: number; raw: number }[], mode: Aggregation): number | null {
  if (!evals.length) return null;
  if (mode === "sum") return round2(evals.reduce((s, e) => s + e.raw, 0));
  const key = mode === "mean" ? "raw" : "weighted";
  return round2(evals.reduce((s, e) => s + e[key], 0) / evals.length);
}

/**
 * Ranks by score, highest first (1, 1, 3 for a tie). With highest_max_criterion, equal scores are
 * ordered by the tiebreak value; anything still equal shares a rank. Every shared rank is flagged
 * `tied` for review: no hidden rule resolves it. Unscored rows get no rank.
 */
export function rank<T extends { score: number | null; tiebreak?: number | null }>(rows: T[], rule: TieRule): (T & { rank: number | null; tied: boolean })[] {
  const key = (r: T) => (rule === "highest_max_criterion" ? `${r.score}|${r.tiebreak ?? -1}` : `${r.score}`);
  const scored = rows.filter((r) => r.score != null).sort((a, b) => b.score! - a.score! || (rule === "highest_max_criterion" ? (b.tiebreak ?? -1) - (a.tiebreak ?? -1) : 0));
  const counts = new Map<string, number>();
  for (const r of scored) counts.set(key(r), (counts.get(key(r)) ?? 0) + 1);
  const firstIndex = new Map<string, number>();
  const ranked = scored.map((r, i) => {
    if (!firstIndex.has(key(r))) firstIndex.set(key(r), i);
    return { ...r, rank: firstIndex.get(key(r))! + 1, tied: counts.get(key(r))! > 1 };
  });
  return [...ranked, ...rows.filter((r) => r.score == null).map((r) => ({ ...r, rank: null, tied: false }))];
}
