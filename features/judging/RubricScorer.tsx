"use client";

import type { RubricCriterion } from "@/types/platform";
import { cn } from "@/lib/accent";
import { inputCls } from "@/components/ui/app-kit";

/** Dynamic rubric form. Used by the judge workspace and the admin rubric preview. */
export function RubricScorer({ criteria, scores, feedback, onScore, onFeedback, disabled, errors = {} }: {
  criteria: RubricCriterion[];
  scores: Record<string, number>;
  feedback: Record<string, string>;
  onScore: (id: string, v: number) => void;
  onFeedback: (id: string, v: string) => void;
  disabled?: boolean;
  errors?: Record<string, string>;
}) {
  return (
    <ol className="space-y-4">
      {criteria.map((c, i) => {
        const v = scores[c.id];
        const id = `crit-${c.id}`;
        return (
          <li key={c.id} className={cn("rounded-2xl border bg-white p-4", errors[c.id] ? "border-coral" : "border-ink/10")}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <label htmlFor={id} className="font-semibold"><span className="text-ink/40 tabular-nums">{i + 1}. </span>{c.name}</label>
                {c.description && <p className="text-xs text-ink/60">{c.description}</p>}
              </div>
              <span className="shrink-0 rounded-full bg-ink/5 px-2 py-0.5 text-xs font-semibold">{c.weight}% · max {c.maxScore}</span>
            </div>
            {c.instructions && <p className="mt-2 rounded-lg bg-ice px-3 py-2 text-xs">{c.instructions}</p>}
            {c.levels.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label={`${c.name} quick levels`}>
                {c.levels.map((l) => (
                  <button key={l.label + l.score} type="button" disabled={disabled} aria-pressed={v === l.score} onClick={() => onScore(c.id, l.score)} className={cn("rounded-full border px-3 py-1 text-xs font-semibold", v === l.score ? "border-ink bg-yellow" : "border-ink/20 hover:border-ink/50")}>
                    {l.label} · {l.score}
                  </button>
                ))}
              </div>
            )}
            <div className="mt-3 flex items-center gap-3">
              <input type="range" min={0} max={c.maxScore} step={0.5} value={v ?? 0} disabled={disabled} onChange={(e) => onScore(c.id, Number(e.target.value))} className="flex-1 accent-blue" aria-label={`${c.name} score slider`} />
              <input
                id={id}
                type="number"
                min={0}
                max={c.maxScore}
                step={0.5}
                disabled={disabled}
                value={v ?? ""}
                placeholder="—"
                onChange={(e) => e.target.value !== "" && onScore(c.id, Math.min(c.maxScore, Math.max(0, Number(e.target.value))))}
                className={cn(inputCls, "w-20 py-1.5 text-center font-semibold tabular-nums")}
                aria-invalid={!!errors[c.id] || undefined}
              />
            </div>
            <textarea
              aria-label={`Feedback for ${c.name}${c.requireFeedback ? " (required)" : ""}`}
              placeholder={c.requireFeedback ? "Feedback (required)" : "Feedback (optional)"}
              disabled={disabled}
              value={feedback[c.id] ?? ""}
              onChange={(e) => onFeedback(c.id, e.target.value)}
              className={cn(inputCls, "mt-3 min-h-14 text-sm")}
            />
            {errors[c.id] && <p role="alert" className="mt-1 text-xs font-semibold text-[#b3261e]">{errors[c.id]}</p>}
          </li>
        );
      })}
    </ol>
  );
}
