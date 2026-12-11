import { describe, expect, it } from "vitest";
import { decrypt, encrypt, hashToken, randomToken, safeEqual } from "@/server/security/token";

const key = Buffer.alloc(32, 1).toString("base64");

describe("tokens", () => {
  it("are 256-bit, URL safe and unique", () => {
    const set = new Set(Array.from({ length: 1000 }, () => randomToken()));
    expect(set.size).toBe(1000);
    const t = [...set][0];
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(t, "base64url")).toHaveLength(32);
  });

  it("hash deterministically and never equal the token", () => {
    const t = randomToken();
    expect(hashToken(t)).toBe(hashToken(t));
    expect(hashToken(t)).not.toContain(t);
  });

  it("round-trip through AES-GCM and reject tampering or a different record", () => {
    const sealed = encrypt("secret-credential", key, "ticket:1");
    expect(sealed).not.toContain("secret");
    expect(decrypt(sealed, key, "ticket:1")).toBe("secret-credential");
    expect(() => decrypt(sealed, key, "ticket:2")).toThrow();
    const raw = Buffer.from(sealed, "base64url");
    raw[raw.length - 1] ^= 1;
    expect(() => decrypt(raw.toString("base64url"), key, "ticket:1")).toThrow();
  });

  it("compare in constant time", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});
