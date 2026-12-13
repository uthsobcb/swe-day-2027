import { describe, expect, it } from "vitest";
import { aggregateTotals, evaluationTotals, rank, round2, rubricProblems, scoreProblems } from "@/server/modules/judging/scoring";

const C = [
  { criterionId: "idea", name: "Idea", maximumPoints: 10, weight: 60, feedbackRequired: true },
  { criterionId: "code", name: "Code", maximumPoints: 3, weight: 40, feedbackRequired: false },
];

describe("scoring", () => {
  it("rounds half away from zero at two decimals", () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(2.675)).toBe(2.68);
    expect(round2(-1.005)).toBe(-1.01);
  });

  it("checks rubric weights and score bounds, feedback only on submit", () => {
    expect(rubricProblems([])).toHaveLength(1);
    expect(rubricProblems([{ ...C[0], weight: 33.33 }, { ...C[1], weight: 66.66 }])[0].message).toContain("99.99");
    expect(rubricProblems(C)).toEqual([]);
    expect(scoreProblems(C, [{ criterionId: "idea", awardedPoints: 11, feedback: "" }], { complete: false })).toHaveLength(1);
    expect(scoreProblems(C, [{ criterionId: "idea", awardedPoints: -1, feedback: "" }], { complete: false })).toHaveLength(1);
    expect(scoreProblems(C, [{ criterionId: "nope", awardedPoints: 1, feedback: "" }], { complete: false })).toHaveLength(1);
    expect(scoreProblems(C, [{ criterionId: "idea", awardedPoints: 7, feedback: "" }], { complete: false })).toEqual([]);
    expect(scoreProblems(C, [{ criterionId: "idea", awardedPoints: 7, feedback: "" }], { complete: true }).map((p) => p.path)).toEqual(["idea", "code"]);
  });

  it("computes weighted and raw totals, then aggregates", () => {
    // idea 7/10 × 60 = 42, code 2/3 × 40 = 26.666… → 68.67
    expect(evaluationTotals(C, [{ criterionId: "idea", awardedPoints: 7, feedback: "x" }, { criterionId: "code", awardedPoints: 2, feedback: "" }])).toEqual({ weighted: 68.67, raw: 9 });
    const evs = [{ weighted: 68.67, raw: 9 }, { weighted: 80, raw: 11 }];
    expect(aggregateTotals(evs, "weighted_mean")).toBe(74.34);
    expect(aggregateTotals(evs, "mean")).toBe(10);
    expect(aggregateTotals(evs, "sum")).toBe(20);
    expect(aggregateTotals([], "sum")).toBeNull();
  });

  it("keeps and flags ties unless a tiebreak separates them", () => {
    const rows = [{ id: "a", score: 80, tiebreak: 5 }, { id: "b", score: 90, tiebreak: 1 }, { id: "c", score: 80, tiebreak: 7 }, { id: "d", score: null }];
    expect(rank(rows, "shared_rank").map((r) => [r.id, r.rank, r.tied])).toEqual([["b", 1, false], ["a", 2, true], ["c", 2, true], ["d", null, false]]);
    expect(rank(rows, "highest_max_criterion").map((r) => [r.id, r.rank, r.tied])).toEqual([["b", 1, false], ["c", 2, false], ["a", 3, false], ["d", null, false]]);
  });
});
