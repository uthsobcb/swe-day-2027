import { describe, expect, it, vi } from "vitest";

vi.mock("next-auth", () => ({ default: () => ({}), CredentialsSignin: class {} }));
vi.mock("next-auth/providers/credentials", () => ({ default: () => ({}) }));
vi.mock("next-auth/providers/google", () => ({ default: {} }));

describe("googlePicture", () => {
  it("accepts only https Google avatar URLs", async () => {
    const { googlePicture } = await import("@/server/security/authentication");
    expect(googlePicture("https://lh3.googleusercontent.com/a/abc=s96-c")).toBe("https://lh3.googleusercontent.com/a/abc=s96-c");
    for (const bad of ["http://lh3.googleusercontent.com/a/x", "https://evil.com/googleusercontent.com", "https://googleusercontent.com.evil.com/x", "javascript:alert(1)", 42, null, "https://lh3.googleusercontent.com/" + "a".repeat(600)])
      expect(googlePicture(bad)).toBeNull();
  });
});
