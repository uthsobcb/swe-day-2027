import { describe, expect, it } from "vitest";
import { formatReference } from "@/server/utils/identifiers";

describe("formatReference", () => {
  it("looks random, keeps the width, and never repeats within the range", () => {
    expect(formatReference("participant", 1)).toBe("SWE-P-711953");
    const seen = new Set<string>();
    for (let i = 1; i <= 9000; i++) {
      const r = formatReference("team", i);
      expect(r).toMatch(/^SWE-TEAM-[1-9]\d{3}$/);
      seen.add(r);
    }
    expect(seen.size).toBe(9000);
    for (let i = 1; i <= 2000; i++) expect(formatReference("ticket", i)).toMatch(/^SWE-T-[1-9]\d{5}$/);
  });
});
