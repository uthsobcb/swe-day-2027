import { describe, expect, it } from "vitest";
import { stepIssues, type Registration } from "@/lib/registration";
import { feeFor, registrationFee, windowOpen } from "@/server/modules/event/event.service";
import { segmentEligible, segmentRegistrationOpen, TRANSITIONS } from "@/server/modules/registration/registration.service";
import { findConflicts } from "@/server/modules/schedule/schedule.service";

const now = new Date("2027-01-10T00:00:00Z");
const ev = (fee: Record<string, number>) => ({ feeConfiguration: { byCategory: fee } }) as never;

describe("pay now on the review step", () => {
  const review = (payMethod: string, payTxn: string) => stepIssues(4, { payMethod, payTxn } as Registration).map((i) => i.field);
  it("needs both for a reported payment, and treats a method alone as paying later", () => {
    expect(review("", "")).toEqual([]);
    expect(review("bKash", "")).toEqual([]);
    expect(review("bKash", "9fk3l2xq7a")).toEqual([]);
    expect(review("bKash", "abc")).toEqual(["payTxn"]);
    expect(review("", "9FK3L2XQ7A")).toEqual(["payMethod"]);
  });
});

describe("registration rules", () => {
  it("windows honour the switch and both timestamps", () => {
    expect(windowOpen(true, null, null, now)).toBe(true);
    expect(windowOpen(false, null, null, now)).toBe(false);
    expect(windowOpen(true, new Date("2027-01-11"), null, now)).toBe(false);
    expect(windowOpen(true, null, new Date("2027-01-09"), now)).toBe(false);
  });

  it("segments must be published and open", () => {
    const base = { publicationStatus: "published", lifecycleStatus: "registrationOpen", registrationOpensAt: null, registrationClosesAt: null } as const;
    expect(segmentRegistrationOpen(base, now)).toBe(true);
    expect(segmentRegistrationOpen({ ...base, publicationStatus: "draft" }, now)).toBe(false);
    expect(segmentRegistrationOpen({ ...base, lifecycleStatus: "upcoming" }, now)).toBe(false);
  });

  it("eligibility: empty list means everyone", () => {
    expect(segmentEligible({ eligibilityRules: { categories: [] } }, "guest")).toBe(true);
    expect(segmentEligible({ eligibilityRules: { categories: ["student"] } }, "guest")).toBe(false);
  });

  it("fees come from configuration only; unknown or invalid amounts are free", () => {
    expect(feeFor(ev({ student: 50000 }), "student")).toEqual({ amountMinorUnits: 50000, rule: "category:student" });
    expect(feeFor(ev({ student: 50000 }), "faculty").amountMinorUnits).toBe(0);
    expect(feeFor(ev({ student: 12.5 }), "student").amountMinorUnits).toBe(0);
  });

  it("adds per-person segment fees, except segments charged on approval", () => {
    const e = ev({ student: 50000, faculty: 100000 });
    const segs = [{ slug: "ai-hackathon", feeMinorUnits: 20000 }, { slug: "futsal", feeMinorUnits: 20000, feeChargedOn: "registration" }, { slug: "project-showcase", feeMinorUnits: 20000, feeChargedOn: "approval" }];
    expect(registrationFee(e, "student", segs)).toEqual({ amountMinorUnits: 90000, rule: "category:student+segment:ai-hackathon+segment:futsal" });
    expect(registrationFee(e, "faculty", []).amountMinorUnits).toBe(100000);
    expect(registrationFee(e, "student", [segs[2]]).amountMinorUnits).toBe(50000);
  });

  it("the state machine has no path out of rejected or cancelled", () => {
    const sources = new Set(Object.values(TRANSITIONS).flat());
    expect(sources.has("rejected" as never)).toBe(false);
    expect(sources.has("cancelled" as never)).toBe(false);
  });

  it("detects overlaps between different segments only", () => {
    const a = { id: "hack", localStartTime: "09:00", localEndTime: "16:00", segments: ["ai-hackathon"] };
    const finals = { id: "finals", localStartTime: "15:30", localEndTime: "16:00", segments: ["ai-hackathon"] };
    const futsal = { id: "futsal", localStartTime: "09:00", localEndTime: "16:00", segments: ["futsal"] };
    const band = { id: "band", localStartTime: "16:00", localEndTime: "18:30", segments: ["live-band"] };
    expect(findConflicts([a, finals, futsal, band])).toEqual([["hack", "futsal"], ["finals", "futsal"]]);
  });
});
