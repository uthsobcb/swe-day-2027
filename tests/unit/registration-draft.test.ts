import { describe, expect, it } from "vitest";
import type { Registration } from "@/lib/registration";
import { parseDraft, serializeDraft } from "@/lib/registration-draft";

const blank = {
  fullName: "", category: "Student", studentId: "", university: "DIU", department: "SWE", batch: "", email: "", phone: "", segments: [],
  tshirt: "", dietary: "", accessibility: "", authMethod: "password", password: "", confirm: "",
  terms: false as unknown as true, privacy: false as unknown as true, simulatePayment: true, payMethod: "", payTxn: "",
} as Registration;
const filled: Registration = { ...blank, fullName: "Ada", segments: ["futsal"], password: "hunter2-secret", confirm: "hunter2-secret", terms: true, privacy: true, payMethod: "bKash", payTxn: "9FK3L2XQ7A" };
const DAY = 24 * 3_600_000;

describe("registration draft", () => {
  it("restores the form without ever keeping the password or consents", () => {
    const raw = serializeDraft(filled, 4, 0);
    expect(raw).not.toContain("hunter2");
    expect(parseDraft(raw, blank, DAY)).toEqual({ values: { ...filled, password: "", confirm: "", terms: false, privacy: false }, step: 3 });
  });

  it("ignores expired, missing and tampered drafts", () => {
    expect(parseDraft(serializeDraft(filled, 1, 0), blank, 8 * DAY)).toBeNull();
    expect(parseDraft(null, blank)).toBeNull();
    expect(parseDraft("{oops", blank)).toBeNull();
    expect(parseDraft(JSON.stringify({ at: 0, step: -5, values: { fullName: 7, segments: [1], password: "x", extra: 1 } }), blank, 1)).toEqual({ values: blank, step: 0 });
  });
});
