import { formatReference } from "@/server/utils/identifiers";
import { beforeEach, describe, expect, it } from "vitest";
import type { Types } from "mongoose";
import { Outbox, Segment, SegmentRegistration, Submission, SubmissionForm, Team } from "@/server/models";
import {
  acknowledgeRules, addSubmissionNote, getPublishedFormBySlug, listSubmissionsAdmin, loadSubmissionFor, mySubmissions, publishForm, saveDraft,
  saveFormDraft, setSubmissionStatus, submissionDto, submit,
} from "@/server/modules/submission/submission.service";
import { createTeam, joinByCode } from "@/server/modules/team/team.service";
import { resetDb } from "./db";
import { seedEvent, seedSegment, signUp } from "./fixtures";
import { actor, ref } from "./helpers";

const FIELDS = [
  { id: "project_name", type: "short_text" as const, label: "Project name", required: true },
  { id: "repo", type: "repo_url" as const, label: "Repository", required: true },
];
let eventId: Types.ObjectId;
let hackId: string;
let soloId: string;
const coordinator = () => actor(undefined, [{ role: "segmentCoordinator", segmentIds: [hackId, soloId] }]);

beforeEach(async () => {
  await resetDb();
  eventId = (await seedEvent())._id;
  hackId = String((await seedSegment(eventId, "hack", { participationType: "team", submissionsOpen: true }))._id);
  soloId = String((await seedSegment(eventId, "solo", { participationType: "individual", submissionsOpen: true }))._id);
});

async function publish(slug = "hack", fields = FIELDS) {
  await saveFormDraft(coordinator(), slug, fields, "req");
  return publishForm(coordinator(), slug, "req");
}

describe("forms", () => {
  it("needs segment.update for that segment; drafts stay hidden from participants", async () => {
    await expect(saveFormDraft(actor(), "hack", FIELDS, "req")).rejects.toMatchObject({ status: 403 });
    const elsewhere = actor(undefined, [{ role: "segmentCoordinator", segmentIds: [soloId] }]);
    await expect(saveFormDraft(elsewhere, "hack", FIELDS, "req")).rejects.toMatchObject({ status: 403 });
    await saveFormDraft(coordinator(), "hack", FIELDS, "req");
    expect(await getPublishedFormBySlug("hack")).toBeNull();
    expect((await Segment.findById(hackId).lean())!.submissionFormId).not.toBeNull();
  });

  it("publishes immutable versions; editing starts the next draft", async () => {
    const v1 = await publish();
    expect(v1).toMatchObject({ version: 1, status: "published" });
    await expect(publishForm(coordinator(), "hack", "req")).rejects.toMatchObject({ status: 409 });
    await saveFormDraft(coordinator(), "hack", [...FIELDS, { id: "notes", type: "long_text" as const, label: "Notes", required: false }], "req");
    const live = await getPublishedFormBySlug("hack");
    expect(live).toMatchObject({ version: 1 });
    expect(live!.fields).toHaveLength(2);
    expect(await publishForm(coordinator(), "hack", "req")).toMatchObject({ version: 2, publishedVersions: [{ version: 1 }, { version: 2 }] });
  });

  it("refuses to publish file fields while uploads are off", async () => {
    await saveFormDraft(coordinator(), "hack", [{ id: "deck", type: "file", label: "Deck", required: true }], "req");
    await expect(publishForm(coordinator(), "hack", "req")).rejects.toMatchObject({ status: 422 });
    expect((await SubmissionForm.findOne().lean())!.status).toBe("draft");
  });
});

describe("participant submissions", () => {
  async function team() {
    const a = await signUp(["hack"]);
    const b = await signUp(["hack"]);
    const id = await createTeam(a.participant._id, { segment: "hack", name: "T", description: "" }, ref(a.userId));
    await joinByCode(b.participant._id, (await Team.findById(id).lean())!.joinCode!, ref(b.userId));
    return { a, b, teamId: id };
  }

  it("needs a published form, an open window and a team in team segments", async () => {
    const solo = await signUp(["hack"]);
    const draft = { segment: "hack", answers: { project_name: "X" } };
    await expect(saveDraft(solo.participant._id, draft, ref(solo.userId))).rejects.toMatchObject({ status: 409 });
    await publish();
    await expect(saveDraft(solo.participant._id, draft, ref(solo.userId))).rejects.toMatchObject({ status: 403 });
    await Segment.updateOne({ _id: hackId }, { $set: { submissionsOpen: false } });
    const { a } = await team();
    await expect(saveDraft(a.participant._id, draft, ref(a.userId))).rejects.toMatchObject({ status: 409 });
  });

  it("shares one team draft between members; collapses autosaves; submit checks required fields", async () => {
    await publish();
    const { a, b } = await team();
    const id = await saveDraft(a.participant._id, { segment: "hack", answers: { project_name: "Rover" } }, ref(a.userId));
    expect(await saveDraft(b.participant._id, { segment: "hack", answers: { project_name: "Rover 2" } }, ref(b.userId))).toEqual(id);
    let sub = (await Submission.findById(id).lean())!;
    expect(sub).toMatchObject({ submissionReference: formatReference("submission", 1), ownerType: "team", title: "Rover 2", status: "draft" });
    expect(sub.versions).toHaveLength(1);
    await expect(saveDraft(a.participant._id, { segment: "hack", answers: { evil: "x" } }, ref(a.userId))).rejects.toMatchObject({ status: 422 });

    await expect(submit(sub, b.participant._id, ref(b.userId))).rejects.toMatchObject({ status: 422, details: [{ path: "repo" }] });
    await saveDraft(a.participant._id, { segment: "hack", answers: { project_name: "Rover", repo: "https://github.com/t/rover" } }, ref(a.userId));
    await submit((await Submission.findById(id).lean())!, b.participant._id, ref(b.userId));
    sub = (await Submission.findById(id).lean())!;
    expect(sub).toMatchObject({ status: "submitted", formVersion: 1 });
    expect(sub.versions.map((v) => v.kind)).toEqual(["draft", "submitted"]);

    await saveDraft(a.participant._id, { segment: "hack", answers: { project_name: "Rover v2", repo: "https://github.com/t/rover" } }, ref(a.userId));
    await submit((await Submission.findById(id).lean())!, a.participant._id, ref(a.userId));
    expect((await Submission.findById(id).lean())!.status).toBe("resubmitted");
    expect((await mySubmissions(b.participant._id))[0]).toMatchObject({ segment: "hack", ownerType: "team", open: true, submission: { status: "resubmitted" } });
    expect((await Outbox.find({ "payload.template": "submissionReceived" }).lean()).map((m) => m.payload.to)).toEqual([b.email, a.email]);
  });

  it("staff review the submitted copy while later edits stay a draft", async () => {
    await publish();
    const { a, b } = await team();
    const id = await saveDraft(a.participant._id, { segment: "hack", answers: { project_name: "Rover", repo: "https://github.com/t/rover" } }, ref(a.userId));
    await submit((await Submission.findById(id).lean())!, a.participant._id, ref(a.userId));
    expect(submissionDto((await Submission.findById(id).lean())!).unsubmittedChanges).toBe(false);
    await saveDraft(b.participant._id, { segment: "hack", answers: { project_name: "Half-done edit" } }, ref(b.userId));
    const sub = (await Submission.findById(id).lean())!;
    expect(submissionDto(sub)).toMatchObject({ status: "submitted", unsubmittedChanges: true, answers: { project_name: "Half-done edit" } });
    expect(submissionDto(sub, { staff: true }).answers).toEqual({ project_name: "Rover", repo: "https://github.com/t/rover" });
    // The admin list finds the team's submission from any member.
    const { rows } = await listSubmissionsAdmin(coordinator(), new URLSearchParams({ participantId: String(b.participant._id) }));
    expect(rows).toEqual([expect.objectContaining({ id: String(id), answers: { project_name: "Rover", repo: "https://github.com/t/rover" } })]);
  });

  it("refuses submitting with a stale copy after a teammate saved", async () => {
    await publish();
    const { a, b } = await team();
    const id = await saveDraft(a.participant._id, { segment: "hack", answers: { project_name: "R", repo: "https://github.com/t/r" } }, ref(a.userId));
    const stale = (await Submission.findById(id).lean())!;
    await saveDraft(b.participant._id, { segment: "hack", answers: { project_name: "R" } }, ref(b.userId));
    await expect(submit(stale, a.participant._id, ref(a.userId))).rejects.toMatchObject({ status: 409 });
  });

  it("hides submissions from everyone but owners and scoped staff", async () => {
    await publish("solo");
    const p = await signUp(["solo"]);
    const other = await signUp(["solo"]);
    const id = String(await saveDraft(p.participant._id, { segment: "solo", answers: { project_name: "Mine" } }, ref(p.userId)));
    await expect(loadSubmissionFor(actor(other.userId), id)).rejects.toMatchObject({ status: 404 });
    await expect(loadSubmissionFor(actor(undefined, [{ role: "segmentCoordinator", segmentIds: [hackId] }]), id)).rejects.toMatchObject({ status: 404 });
    await expect(loadSubmissionFor(coordinator(), id)).resolves.toMatchObject({ staff: true, isOwner: false });
    await expect(loadSubmissionFor(coordinator(), id, { ownerOnly: true })).rejects.toMatchObject({ status: 404 });
    expect((await loadSubmissionFor(actor(p.userId), id)).isOwner).toBe(true);
  });
});

describe("staff review", () => {
  it("follows the review transitions, needs reasons, keeps notes internal", async () => {
    await publish("solo");
    const p = await signUp(["solo"]);
    const id = await saveDraft(p.participant._id, { segment: "solo", answers: { project_name: "X", repo: "https://github.com/x/y" } }, ref(p.userId));
    // Drafts are not reviewable and do not appear in the staff list.
    await expect(setSubmissionStatus(coordinator(), String(id), "accepted", null, "req")).rejects.toMatchObject({ status: 409 });
    expect((await listSubmissionsAdmin(coordinator(), new URLSearchParams())).rows).toHaveLength(0);

    await submit((await Submission.findById(id).lean())!, p.participant._id, ref(p.userId));
    await expect(setSubmissionStatus(coordinator(), String(id), "changesRequested", null, "req")).rejects.toMatchObject({ status: 422 });
    await setSubmissionStatus(coordinator(), String(id), "changesRequested", "Add a README", "req");
    await addSubmissionNote(coordinator(), String(id), "Looks promising", "req");
    const { rows } = await listSubmissionsAdmin(coordinator(), new URLSearchParams());
    expect(rows[0]).toMatchObject({ status: "changesRequested", ownerName: p.participant.fullName, segment: "solo", internalNotes: [{ text: "Looks promising" }] });
    const sub = (await Submission.findById(id).lean())!;
    expect(submissionDto(sub)).not.toHaveProperty("internalNotes");

    // Participants can resubmit after changes are requested.
    await submit(sub, p.participant._id, ref(p.userId));
    expect((await Submission.findById(id).lean())!.status).toBe("resubmitted");
    await expect(setSubmissionStatus(actor(undefined, [{ role: "judge", segmentIds: [soloId] }]), String(id), "accepted", null, "req")).rejects.toMatchObject({ status: 404 });
  });
});

describe("rules acknowledgement", () => {
  it("records the first acknowledgement only", async () => {
    const p = await signUp(["solo"]);
    const first = await acknowledgeRules(p.participant._id, "solo", ref(p.userId));
    const again = await acknowledgeRules(p.participant._id, "solo", ref(p.userId));
    expect(first.rulesAcknowledgedAt).toBeInstanceOf(Date);
    expect(again.rulesAcknowledgedAt).toEqual(first.rulesAcknowledgedAt);
    await expect(acknowledgeRules(p.participant._id, "hack", ref(p.userId))).rejects.toMatchObject({ status: 404 });
    expect((await SegmentRegistration.findOne({ participantId: p.participant._id }).lean())!.rulesAcknowledgedAt).toEqual(first.rulesAcknowledgedAt);
  });
});
