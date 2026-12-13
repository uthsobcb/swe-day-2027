import { formatReference } from "@/server/utils/identifiers";
import { beforeEach, describe, expect, it } from "vitest";
import { AuthToken, AuditLog, Outbox, Participant, User } from "@/server/models";
import { changePassword, registerAccount, requestPasswordReset, resendVerification, resetPassword, verifyEmail } from "@/server/modules/auth/auth.service";
import { processOutbox } from "@/server/integrations/queue/outbox";
import { verifyPassword } from "@/server/security/password";
import { resetDb } from "./db";

const profile = { fullName: "Test Student", studentId: "221-35-001", university: "Daffodil International University", participantCategory: "student" as const };

/** Pulls the raw token out of the queued email link, as the recipient would. */
async function lastLinkToken() {
  const job = await Outbox.findOne({ status: "pending" }).sort({ createdAt: -1 }).lean();
  const url = (job!.payload as { vars: { url: string } }).vars.url;
  return new URL(url).searchParams.get("token")!;
}

beforeEach(resetDb);

describe("account registration", () => {
  it("creates user + participant atomically, hashes the password and queues verification", async () => {
    const r = await registerAccount({ name: "Test", email: " Test@Example.com ", password: "correct horse", participant: profile }, "req_test1234");
    expect(r.participantReference).toBe(formatReference("participant", 1));
    const u = await User.findOne({ normalizedEmail: "test@example.com" }).select("+passwordHash").lean();
    expect(u!.accountStatus).toBe("pendingVerification");
    expect(u!.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await Participant.countDocuments({ userId: u!._id })).toBe(1);
    expect(await Outbox.countDocuments({ eventType: "email.send" })).toBe(1);
    expect(await AuditLog.countDocuments({ action: "account.register" })).toBe(1);
  });

  it("rejects a duplicate email regardless of case", async () => {
    await registerAccount({ name: "A", email: "dup@example.com", password: "password-1" }, "r1");
    await expect(registerAccount({ name: "B", email: "DUP@example.com", password: "password-2" }, "r2")).rejects.toMatchObject({ status: 409 });
  });

  it("rolls back the user when the participant profile conflicts", async () => {
    await registerAccount({ name: "A", email: "a@example.com", password: "password-1", participant: profile }, "r1");
    await expect(registerAccount({ name: "B", email: "b@example.com", password: "password-2", participant: profile }, "r2")).rejects.toMatchObject({ status: 409 });
    expect(await User.exists({ normalizedEmail: "b@example.com" })).toBeNull();
  });

  it("lets exactly one of several concurrent sign-ups with the same email win", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, (_, i) => registerAccount({ name: `U${i}`, email: "race@example.com", password: "password-1" }, `r${i}`)),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await User.countDocuments({ normalizedEmail: "race@example.com" })).toBe(1);
  });
});

describe("email verification", () => {
  it("activates the account with a single-use token", async () => {
    await registerAccount({ name: "V", email: "v@example.com", password: "password-1" }, "r");
    const token = await lastLinkToken();
    expect(await AuthToken.exists({ tokenHash: token })).toBeNull(); // stored hashed only
    await verifyEmail(token);
    const u = await User.findOne({ normalizedEmail: "v@example.com" }).lean();
    expect(u!.accountStatus).toBe("active");
    expect(u!.emailVerifiedAt).toBeInstanceOf(Date);
    await expect(verifyEmail(token)).rejects.toMatchObject({ status: 422 });
  });

  it("does not reveal whether an account exists", async () => {
    await expect(resendVerification("nobody@example.com")).resolves.toBeUndefined();
    await expect(requestPasswordReset("nobody@example.com")).resolves.toBeUndefined();
    expect(await Outbox.countDocuments()).toBe(0);
  });

  it("invalidates the previous link when a new one is sent", async () => {
    await registerAccount({ name: "V", email: "v2@example.com", password: "password-1" }, "r");
    const first = await lastLinkToken();
    await resendVerification("v2@example.com");
    await expect(verifyEmail(first)).rejects.toMatchObject({ status: 422 });
    await verifyEmail(await lastLinkToken());
  });
});

describe("password reset and change", () => {
  it("resets the password, verifies the email and ends existing sessions", async () => {
    await registerAccount({ name: "R", email: "r@example.com", password: "old-password" }, "r");
    await Outbox.deleteMany({});
    await requestPasswordReset("r@example.com");
    const token = await lastLinkToken();
    await resetPassword(token, "new-password", "r");
    const u = await User.findOne({ normalizedEmail: "r@example.com" }).select("+passwordHash").lean();
    expect(await verifyPassword(u!.passwordHash, "new-password")).toBe(true);
    expect(u!.sessionVersion).toBe(1);
    expect(u!.accountStatus).toBe("active");
    await expect(resetPassword(token, "another-one", "r")).rejects.toMatchObject({ status: 422 });
  });

  it("passwordless sign-up gets an activation link that sets the password", async () => {
    await registerAccount({ name: "P", email: "p@example.com" }, "r");
    const job = await Outbox.findOne().lean();
    expect((job!.payload as { template: string }).template).toBe("setPassword");
    await resetPassword(await lastLinkToken(), "chosen-password", "r");
    expect((await User.findOne({ normalizedEmail: "p@example.com" }).lean())!.accountStatus).toBe("active");
  });

  it("requires the current password to change it", async () => {
    const { userId } = await registerAccount({ name: "C", email: "c@example.com", password: "old-password" }, "r");
    await expect(changePassword(userId, "wrong-password", "new-password", "r")).rejects.toMatchObject({ status: 422 });
    await changePassword(userId, "old-password", "new-password", "r");
    expect((await User.findById(userId).lean())!.sessionVersion).toBe(1);
  });
});

describe("outbox", () => {
  it("delivers once, then scrubs the one-time link from the payload", async () => {
    await registerAccount({ name: "O", email: "o@example.com", password: "password-1" }, "r");
    const [a, b] = await Promise.all([processOutbox(), processOutbox()]); // concurrent workers
    expect(a.processed + b.processed).toBe(1);
    const job = await Outbox.findOne().lean();
    expect(job!.status).toBe("processed");
    expect(JSON.stringify(job!.payload)).not.toContain("token");
  });
});
