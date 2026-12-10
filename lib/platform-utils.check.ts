// Run: npx tsx lib/platform-utils.check.ts
import assert from "node:assert/strict";
import { aggregate, evaluationScore, rankItems, timeConflicts, toCSV, venueConflicts } from "./platform-utils";
import { createSeed } from "../mocks/seed";

// ranking: shared ranks and tiebreaks
const shared = rankItems([{ id: "a", score: 90 }, { id: "b", score: 95 }, { id: "c", score: 90 }, { id: "d", score: null }], "shared_rank");
assert.deepEqual(shared.map((x) => [x.id, x.rank]), [["b", 1], ["a", 2], ["c", 2], ["d", null]]);
const tb = rankItems([{ id: "a", score: 90, tiebreak: 8 }, { id: "c", score: 90, tiebreak: 9 }], "highest_max_criterion");
assert.deepEqual(tb.map((x) => [x.id, x.rank]), [["c", 1], ["a", 2]]);

// weighted score: full marks = 100, half marks = 50
const rubric = { criteria: [{ id: "x", maxScore: 10, weight: 60 }, { id: "y", maxScore: 5, weight: 40 }] } as never;
assert.equal(evaluationScore({ scores: { x: 10, y: 5 } }, rubric), 100);
assert.equal(evaluationScore({ scores: { x: 5, y: 2.5 } }, rubric), 50);
assert.equal(aggregate([{ weighted: 80, raw: 8 }, { weighted: 60, raw: 6 }], "weighted_mean"), 70);
assert.equal(aggregate([], "mean"), null);

// conflicts
const acts = [{ id: "1", start: "09:00", end: "10:00", venues: ["labs"] }, { id: "2", start: "09:30", end: "11:00", venues: ["ssk"] }, { id: "3", start: "10:00", end: "11:00", venues: ["labs"] }];
assert.equal(timeConflicts(acts).length, 2); // 1-2, 2-3 (1-3 touch, don't overlap)
assert.equal(venueConflicts(acts as never).length, 0);

// csv escaping
assert.equal(toCSV([{ a: 'He said "hi"', b: "x,y" }]), 'a,b\n"He said ""hi""","x,y"');

// seed is deterministic and fictional
const s1 = createSeed(), s2 = createSeed();
assert.deepEqual(s1.participants.slice(0, 5), s2.participants.slice(0, 5));
assert.ok(s1.participants.every((p) => p.email.endsWith(".test") && p.studentId.startsWith("DEMO-")));
assert.ok(new Set(s1.tickets.map((t) => t.credential)).size === s1.tickets.length, "credentials unique");
console.log("platform-utils: all checks passed", { participants: s1.participants.length, teams: s1.teams.length, submissions: s1.submissions.length, checkIns: s1.checkIns.length });
