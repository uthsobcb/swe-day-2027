import { beforeEach, describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { Evaluation, Notification, Result, ResultSet, RoleAssignment, Submission, User } from "@/server/models";
import { publishForm, saveDraft, saveFormDraft, submit } from "@/server/modules/submission/submission.service";
import {
  assignJudges, getRubricForJudge, judgeAssignments, listEvaluationsAdmin, listJudges, publishRubric, removeAssignment, reopenEvaluation, saveEvaluation, saveRubricDraft,
} from "@/server/modules/judging/judging.service";
import { adjustScore, getResultsAdmin, myResults, publicResults, setResultStatus, updateResultSet } from "@/server/modules/judging/results.service";
import { resetDb } from "./db";
import { seedEvent, seedSegment, signUp } from "./fixtures";
import { actor, ref } from "./helpers";

const CRITERIA = [
  { criterionId: "idea", name: "Idea", description: "", maximumPoints: 10, weight: 60, scoringInstructions: "", performanceLevels: [], feedbackRequired: true },
  { criterionId: "code", name: "Code", description: "", maximumPoints: 3, weight: 40, scoringInstructions: "", performanceLevels: [], feedbackRequired: false },
];
let soloId: string;
const coordinator = () => actor(undefined, [{ role: "segmentCoordinator", segmentIds: [soloId] }]);
const admin = () => actor(undefined, [{ role: "eventAdmin" }]);

async function judge(name: string) {
  const u = await User.create({ name, email: `${name}@example.com`, normalizedEmail: `${name}@example.com`, accountStatus: "active" });
  await RoleAssignment.create({ userId: u._id, role: "judge", segmentIds: [soloId] });
  return { id: String(u._id), as: actor(u._id, [{ role: "judge", segmentIds: [soloId] }]) };
}

async function submitted(title: string) {
  const p = await signUp(["solo"]);
  const id = await saveDraft(p.participant._id, { segment: "solo", answers: { project_name: title } }, ref(p.userId));
  await submit((await Submission.findById(id).lean())!, p.participant._id, ref(p.userId));
  return { p, id: String(id) };
}

const scores = (idea: number, code: number, fb = "Solid") => [{ criterionId: "idea", awardedPoints: idea, feedback: fb }, { criterionId: "code", awardedPoints: code, feedback: "" }];

beforeEach(async () => {
  await resetDb();
  const eventId = (await seedEvent())._id;
  soloId = String((await seedSegment(eventId, "solo", { participationType: "individual", submissionsOpen: true }))._id);
  await saveFormDraft(coordinator(), "solo", [{ id: "project_name", type: "short_text", label: "Project", required: true }], "req");
  await publishForm(coordinator(), "solo", "req");
});

describe("rubrics", () => {
  it("publishes only when weights add up to 100; published versions are immutable", async () => {
    await saveRubricDraft(coordinator(), "solo", [{ ...CRITERIA[0], weight: 50 }], "req");
    await expect(publishRubric(coordinator(), "solo", "req")).rejects.toMatchObject({ status: 422 });
    await saveRubricDraft(coordinator(), "solo", CRITERIA, "req");
    expect(await publishRubric(coordinator(), "solo", "req")).toMatchObject({ version: 1, status: "published" });
    const next = await saveRubricDraft(coordinator(), "solo", [{ ...CRITERIA[0], weight: 100 }], "req");
    expect(next).toMatchObject({ version: 2, status: "draft", publishedVersions: [{ version: 1, criteria: [{ weight: 60 }, { weight: 40 }] }] });
    await expect(saveRubricDraft(actor(), "solo", CRITERIA, "req")).rejects.toMatchObject({ status: 403 });
  });
});

describe("judging", () => {
  beforeEach(async () => {
    await saveRubricDraft(coordinator(), "solo", CRITERIA, "req");
    await publishRubric(coordinator(), "solo", "req");
  });

  it("assigns only real, unconflicted judges, without duplicates", async () => {
    const a = await judge("ada");
    const { p, id } = await submitted("Rover");
    const outsider = await User.create({ name: "X", email: "x@example.com", normalizedEmail: "x@example.com", accountStatus: "active" });
    await expect(assignJudges(coordinator(), { submissionIds: [id], judgeIds: [String(outsider._id)], deadline: null }, "req")).rejects.toMatchObject({ status: 422 });
    await RoleAssignment.create({ userId: p.userId, role: "judge", segmentIds: [soloId] });
    await expect(assignJudges(coordinator(), { submissionIds: [id], judgeIds: [String(p.userId)], deadline: null }, "req")).rejects.toMatchObject({ status: 409 });
    await expect(assignJudges(actor(undefined, [{ role: "segmentCoordinator", segmentIds: [String(new Types.ObjectId())] }]), { submissionIds: [id], judgeIds: [a.id], deadline: null }, "req")).rejects.toMatchObject({ status: 404 });

    expect(await assignJudges(coordinator(), { submissionIds: [id], judgeIds: [a.id], deadline: null }, "req")).toEqual({ created: 1 });
    expect(await assignJudges(coordinator(), { submissionIds: [id], judgeIds: [a.id], deadline: null }, "req")).toEqual({ created: 0 });
    expect((await Submission.findById(id).lean())!.status).toBe("underReview");
    expect(await listJudges(coordinator())).toContainEqual(expect.objectContaining({ name: "ada", segments: ["solo"], assigned: 1, completed: 0 }));
  });

  it("judges see only their own anonymous assignments, and totals are the server's", async () => {
    const [a, b] = [await judge("ada"), await judge("bo")];
    const s1 = await submitted("Rover");
    const s2 = await submitted("Lander");
    await assignJudges(coordinator(), { submissionIds: [s1.id], judgeIds: [a.id, b.id], deadline: null }, "req");
    await assignJudges(coordinator(), { submissionIds: [s2.id], judgeIds: [b.id], deadline: null }, "req");

    const mine = await judgeAssignments(a.as);
    expect(mine).toHaveLength(1);
    expect(mine[0].submission).toMatchObject({ title: "Rover", answers: { project_name: "Rover" } });
    expect(mine[0].submission).not.toHaveProperty("participantId");
    expect(await getRubricForJudge(a.as, "solo")).toMatchObject({ version: 1 });
    await expect(saveEvaluation(a.as, s2.id, { scores: scores(5, 1), generalFeedback: "" }, { submit: false }, "req")).rejects.toMatchObject({ status: 404 });

    await expect(saveEvaluation(a.as, s1.id, { scores: scores(11, 1), generalFeedback: "" }, { submit: false }, "req")).rejects.toMatchObject({ status: 422 });
    await saveEvaluation(a.as, s1.id, { scores: [scores(7, 2)[0]], generalFeedback: "" }, { submit: false }, "req");
    await expect(saveEvaluation(a.as, s1.id, { scores: scores(7, 2, ""), generalFeedback: "" }, { submit: true }, "req")).rejects.toMatchObject({ status: 422 });
    const done = await saveEvaluation(a.as, s1.id, { scores: scores(7, 2), generalFeedback: "Nice" }, { submit: true }, "req");
    expect(done).toMatchObject({ status: "submitted", totalScore: 68.67, rawScore: 9, rubricVersion: 1 });
    await expect(saveEvaluation(a.as, s1.id, { scores: scores(9, 3), generalFeedback: "" }, { submit: false }, "req")).rejects.toMatchObject({ status: 409 });

    // B's queue never carries A's evaluation.
    expect((await judgeAssignments(b.as)).map((x) => x.evaluation)).toEqual([null, null]);
    // A judge whose role is revoked loses access immediately.
    await expect(judgeAssignments(actor(a.id))).rejects.toMatchObject({ status: 403 });
  });

  it("approves only complete results, publishes a snapshot, and keeps ties and history", async () => {
    const [a, b] = [await judge("ada"), await judge("bo")];
    const s1 = await submitted("Rover");
    const s2 = await submitted("Lander");
    const s3 = await submitted("Probe");
    await assignJudges(coordinator(), { submissionIds: [s1.id, s2.id, s3.id], judgeIds: [a.id, b.id], deadline: null }, "req");
    await expect(getResultsAdmin(coordinator(), "solo")).rejects.toMatchObject({ status: 403 });

    for (const [s, ja, jb] of [[s1, 7, 9], [s2, 8, 8], [s3, 8, 8]] as const) {
      await saveEvaluation(a.as, s.id, { scores: scores(ja, 2), generalFeedback: "" }, { submit: true }, "req");
      if (s !== s3) await saveEvaluation(b.as, s.id, { scores: scores(jb, 2), generalFeedback: "" }, { submit: true }, "req");
    }
    await expect(setResultStatus(admin(), "solo", "approved", "Final", "req")).rejects.toMatchObject({ status: 409 });
    await saveEvaluation(b.as, s3.id, { scores: scores(8, 2), generalFeedback: "" }, { submit: true }, "req");
    expect((await Submission.findById(s3.id).lean())!.status).toBe("evaluated");

    const preview = await getResultsAdmin(admin(), "solo");
    const byTitle = Object.fromEntries(preview.rows.map((r) => [r.title, r]));
    // Weighted: 7→68.67, 9→80.67 (mean 74.67); 8/8 → 74.67 for both others: a three-way tie, flagged.
    expect(byTitle.Rover).toMatchObject({ aggregate: 74.67, rank: 1, tied: true });
    expect(byTitle.Lander).toMatchObject({ aggregate: 74.67, rank: 1, tied: true });

    await adjustScore(admin(), "solo", s1.id, 1.5, "Bonus for accessibility, per published rules", "req");
    await updateResultSet(admin(), "solo", { awards: { [s1.id]: "Champion" } }, "req");
    await setResultStatus(admin(), "solo", "approved", "Final review done", "req");
    expect(await Result.countDocuments({ calculationVersion: 1 })).toBe(3);
    expect((await myResults(s1.p.participant._id))[0]).toMatchObject({ published: false, result: null });
    expect(await publicResults()).toEqual([]);

    await setResultStatus(admin(), "solo", "published", null, "req");
    expect(await Notification.countDocuments({ userId: s1.p.userId, type: "results" })).toBe(1);
    expect((await myResults(s1.p.participant._id))[0]).toMatchObject({ published: true, result: { rank: 1, aggregateScore: 76.17, award: "Champion", tied: false }, feedback: [] });
    expect((await publicResults("solo"))[0].rows.map((r) => [r.title, r.rank, r.tied])).toEqual([["Rover", 1, false], ["Lander", 2, true], ["Probe", 2, true]]);
    await expect(adjustScore(admin(), "solo", s2.id, 1, "late", "req")).rejects.toMatchObject({ status: 409 });

    // Reopening changes the live preview, never the published snapshot.
    const evs = await listEvaluationsAdmin(coordinator(), s2.id);
    await reopenEvaluation(coordinator(), evs[0].id, "Wrong criterion scored", "req");
    expect(await Evaluation.findById(evs[0].id).lean()).toMatchObject({ status: "reopened", revision: 2, revisions: [{ revision: 1, reason: "Wrong criterion scored" }] });
    expect((await Submission.findById(s2.id).lean())!.status).toBe("underReview");
    expect((await publicResults("solo"))[0].rows).toHaveLength(3);

    await updateResultSet(admin(), "solo", { feedbackReleased: true }, "req");
    expect((await myResults(s1.p.participant._id))[0].feedback).toEqual([expect.objectContaining({ judge: "Judge 1" }), expect.objectContaining({ judge: "Judge 2" })]);
    await setResultStatus(admin(), "solo", "approved", "Correction under way", "req");
    expect((await myResults(s1.p.participant._id))[0].published).toBe(false);
    expect((await ResultSet.findOne().lean())!.publishedVersion).toBeNull();
  });

  it("removing a judge waives them and voids their evaluation", async () => {
    const [a, b] = [await judge("ada"), await judge("bo")];
    const s = await submitted("Rover");
    await assignJudges(coordinator(), { submissionIds: [s.id], judgeIds: [a.id, b.id], deadline: null }, "req");
    await saveEvaluation(a.as, s.id, { scores: scores(7, 2), generalFeedback: "" }, { submit: true }, "req");
    expect((await Submission.findById(s.id).lean())!.status).toBe("underReview");
    const asg = (await judgeAssignments(b.as))[0].assignmentId;
    await removeAssignment(coordinator(), asg, "Conflict of interest declared", "req");
    expect((await Submission.findById(s.id).lean())!.status).toBe("evaluated");
    expect((await getResultsAdmin(admin(), "solo")).rows[0]).toMatchObject({ complete: true, judgeScores: [expect.objectContaining({ judgeName: "ada" })] });
  });

  it("enforces the evaluation deadline", async () => {
    const a = await judge("ada");
    const s = await submitted("Rover");
    await assignJudges(coordinator(), { submissionIds: [s.id], judgeIds: [a.id], deadline: new Date(Date.now() + 60_000).toISOString() }, "req");
    await saveEvaluation(a.as, s.id, { scores: scores(5, 1), generalFeedback: "" }, { submit: false }, "req");
    const { JudgeAssignment } = await import("@/server/models");
    await JudgeAssignment.updateOne({ submissionId: s.id }, { $set: { evaluationDeadline: new Date(Date.now() - 1000) } });
    await expect(saveEvaluation(a.as, s.id, { scores: scores(5, 1), generalFeedback: "" }, { submit: true }, "req")).rejects.toMatchObject({ status: 409 });
  });
});
