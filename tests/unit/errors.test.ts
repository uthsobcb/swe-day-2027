import { describe, expect, it } from "vitest";
import { z } from "zod";
import { toAppError } from "@/server/utils/errors";
import { redact } from "@/server/utils/logger";

describe("error mapping", () => {
  it("maps duplicate keys to 409 without leaking the value", () => {
    const e = toAppError({ code: 11000, keyPattern: { normalizedEmail: 1 }, keyValue: { normalizedEmail: "x@y.z" } });
    expect(e.status).toBe(409);
    expect(JSON.stringify(e.details)).not.toContain("x@y.z");
  });

  it("maps zod errors to 422 with field paths", () => {
    const r = z.object({ email: z.email() }).safeParse({ email: "nope" });
    const e = toAppError(r.error);
    expect(e.status).toBe(422);
    expect(e.details[0].path).toBe("email");
  });

  it("hides unexpected errors behind a generic 500", () => {
    const e = toAppError(new Error("connect ECONNREFUSED mongodb://admin:hunter2@db"));
    expect(e.status).toBe(500);
    expect(e.message).not.toMatch(/hunter2|ECONNREFUSED/);
  });
});

describe("redaction", () => {
  it("removes secrets at any depth", () => {
    const out = JSON.stringify(redact({ user: { passwordHash: "h", email: "a@b.c" }, headers: { authorization: "Bearer x" }, tokens: [{ token: "t" }] }));
    expect(out).not.toMatch(/"h"|Bearer|"t"/);
    expect(out).toContain("a@b.c");
  });
});
