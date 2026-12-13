import { describe, expect, it } from "vitest";
import { answerProblems, formDraftSchema, publishProblems, type FormField } from "@/server/modules/submission/submission.rules";

const f = (over: Partial<FormField> & Pick<FormField, "id" | "type">): FormField => ({ label: over.id, required: false, ...over });
const fields = [
  f({ id: "intro", type: "heading" }),
  f({ id: "project_name", type: "short_text", required: true }),
  f({ id: "repo", type: "repo_url", required: true }),
  f({ id: "track", type: "select", options: ["web", "ai"] }),
  f({ id: "model", type: "short_text", required: true, showIf: { fieldId: "track", equals: "ai" } }),
  f({ id: "stack", type: "checkboxes", options: ["react", "go"] }),
  f({ id: "agree", type: "acknowledgement", required: true }),
];
const paths = (p: { path?: string }[]) => p.map((x) => x.path).sort();

describe("answerProblems", () => {
  it("lets drafts leave required fields empty but still checks types and unknown keys", () => {
    expect(answerProblems(fields, { project_name: "X" }, { complete: false })).toEqual([]);
    expect(paths(answerProblems(fields, { repo: "not a url", hacker: 1, intro: "x" }, { complete: false }))).toEqual(["hacker", "intro", "repo"]);
  });

  it("requires visible required fields on submit, and skips hidden ones", () => {
    expect(paths(answerProblems(fields, { track: "web" }, { complete: true }))).toEqual(["agree", "project_name", "repo"]);
    const ok = { project_name: "X", repo: "https://github.com/a/b", track: "web", agree: true };
    expect(answerProblems(fields, ok, { complete: true })).toEqual([]);
    expect(paths(answerProblems(fields, { ...ok, track: "ai" }, { complete: true }))).toEqual(["model"]);
  });

  it("rejects off-list choices, non-repo hosts and oversized text", () => {
    const bad = { track: "blockchain", stack: ["react", "react"], repo: "https://example.com/x", project_name: "x".repeat(301) };
    expect(paths(answerProblems(fields, bad, { complete: false }))).toEqual(["project_name", "repo", "stack", "track"]);
  });

  it("refuses file answers while uploads are not available", () => {
    expect(paths(answerProblems([f({ id: "deck", type: "file" })], { deck: [{ id: "1", name: "a.pdf", size: 1, type: "application/pdf" }] }, { complete: false }))).toEqual(["deck"]);
  });
});

describe("form drafts and publishing", () => {
  it("rejects duplicate ids, choice fields without options and forward conditions", () => {
    const r = formDraftSchema.safeParse({
      fields: [
        { id: "a", type: "short_text", label: "A", showIf: { fieldId: "b", equals: "x" } },
        { id: "b", type: "select", label: "B" },
        { id: "b", type: "short_text", label: "B2" },
      ],
    });
    expect(r.success).toBe(false);
    expect(r.error!.issues.map((i) => i.message).sort()).toEqual(["choice fields need options", "duplicate field id", "must refer to an earlier input field"]);
  });

  it("needs an input field, and no file fields without storage", () => {
    expect(publishProblems([f({ id: "h", type: "heading" })], false)).toHaveLength(1);
    expect(publishProblems([f({ id: "deck", type: "file" })], false)).toHaveLength(1);
    expect(publishProblems([f({ id: "deck", type: "file" })], true)).toEqual([]);
  });
});
