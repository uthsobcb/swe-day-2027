import { beforeEach, describe, expect, it } from "vitest";
import { AuditLog } from "@/server/models";
import { audit } from "@/server/modules/audit/audit.service";
import { hit } from "@/server/security/rate-limit";
import { nextReference } from "@/server/utils/identifiers";
import { route } from "@/server/utils/response";
import { z } from "zod";
import { resetDb } from "./db";

beforeEach(resetDb);

describe("rate limiting", () => {
  it("admits exactly `max` of many concurrent hits", async () => {
    const limit = { name: "t", max: 10, windowSec: 60 };
    const r = await Promise.all(Array.from({ length: 40 }, () => hit(limit, "ip-1")));
    expect(r.filter((x) => x.ok)).toHaveLength(10);
    expect((await hit(limit, "ip-2")).ok).toBe(true);
  });
});

describe("references", () => {
  it("are unique under concurrency", async () => {
    const refs = await Promise.all(Array.from({ length: 50 }, () => nextReference("ticket")));
    expect(new Set(refs).size).toBe(50);
    expect(refs.every((r) => /^SWE-T-\d{6}$/.test(r))).toBe(true);
  });
});

describe("audit log", () => {
  it("is append-only and redacts secrets", async () => {
    await audit({ action: "x", resourceType: "User", newState: { passwordHash: "secret", status: "active" } });
    const doc = await AuditLog.findOne().lean();
    expect(JSON.stringify(doc!.newState)).not.toContain("secret");
    await expect(AuditLog.updateOne({ _id: doc!._id }, { $set: { action: "y" } })).rejects.toThrow(/append-only/);
    await expect(AuditLog.deleteOne({ _id: doc!._id })).rejects.toThrow(/append-only/);
  });
});

describe("route wrapper", () => {
  const handler = route(async (c) => c.body(z.strictObject({ name: z.string().min(2) })));
  const req = (body: string, headers: Record<string, string> = {}) =>
    new Request("http://localhost:3000/api/v1/x", { method: "POST", body, headers: { "content-type": "application/json", origin: "http://localhost:3000", ...headers } });

  it("wraps data in the success envelope with a request id", async () => {
    const res = await handler(req('{"name":"ok"}'));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json).toMatchObject({ success: true, data: { name: "ok" } });
    expect(json.meta.requestId).toMatch(/^req_/);
    expect(res.headers.get("cache-control")).toContain("no-store");
  });

  it("blocks cross-site mutations", async () => {
    const res = await handler(req('{"name":"ok"}', { origin: "https://evil.example" }));
    expect(res.status).toBe(403);
  });

  it("rejects unknown fields (mass assignment) and invalid JSON", async () => {
    const r1 = await handler(req('{"name":"ok","role":"superAdmin"}'));
    expect(r1.status).toBe(422);
    expect((await r1.json()).error.code).toBe("VALIDATION_ERROR");
    expect((await handler(req("{nope"))).status).toBe(400);
  });

  it("enforces the body size limit", async () => {
    const res = await handler(req(JSON.stringify({ name: "x".repeat(70_000) })));
    expect(res.status).toBe(413);
  });
});
