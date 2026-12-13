import "server-only";
import { Types, type ClientSession } from "mongoose";
import { env } from "@/server/config/env";
import { withTransaction } from "@/server/database/transaction";
import { AuthToken, type TokenPurpose } from "@/server/models/auth-token.model";
import { Participant } from "@/server/models/participant.model";
import { User, normalizeEmail } from "@/server/models/user.model";
import { enqueue } from "@/server/integrations/queue/outbox";
import type { TemplateName } from "@/server/integrations/email/templates";
import { audit } from "@/server/modules/audit/audit.service";
import { hashPassword, verifyPassword } from "@/server/security/password";
import { hashToken, randomToken } from "@/server/security/token";
import { AppError, conflict, invalid, notFound } from "@/server/utils/errors";
import { nextReference } from "@/server/utils/identifiers";
import type { ParticipantProfileInput, RegisterInput } from "./auth.schemas";
import { createRegistration, tryAutoConfirm } from "@/server/modules/registration/registration.service";
import { Registration } from "@/server/models/registration.model";
import { evidenceForRegistration } from "@/server/modules/payment/payment.service";

const TTL: Record<TokenPurpose, number> = {
  emailVerification: 24 * 60 * 60_000,
  passwordReset: 30 * 60_000,
  staffInvite: 72 * 60 * 60_000,
};

const LINK: Record<TokenPurpose, { path: string; template: TemplateName }> = {
  emailVerification: { path: "/verify-email", template: "verifyEmail" },
  passwordReset: { path: "/reset-password", template: "resetPassword" },
  staffInvite: { path: "/activate", template: "setPassword" },
};

/** Creates a single-use token (replacing older unused ones of the same purpose) and queues its email. */
export async function issueToken(user: { _id: Types.ObjectId; name: string; email: string }, purpose: TokenPurpose, session: ClientSession) {
  const token = randomToken();
  await AuthToken.deleteMany({ userId: user._id, purpose, usedAt: null }, { session });
  const [doc] = await AuthToken.create([{ userId: user._id, purpose, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + TTL[purpose]) }], { session });
  const { path, template } = LINK[purpose];
  const url = `${env().APP_URL}${path}?token=${encodeURIComponent(token)}`;
  await enqueue("email.send", { to: user.email, template, vars: { name: user.name, url } }, `email:${purpose}:${doc._id}`, session);
}

/** Atomically marks a token used. Expired, used, unknown and wrong-purpose tokens all fail the same way. */
async function consumeToken(token: string, purposes: TokenPurpose[], session: ClientSession) {
  const doc = await AuthToken.findOneAndUpdate(
    { tokenHash: hashToken(token), purpose: { $in: purposes }, usedAt: null, expiresAt: { $gt: new Date() } },
    { $set: { usedAt: new Date() } },
    { session, returnDocument: "after" },
  ).lean();
  if (!doc) throw invalid("This link is invalid or has expired.", [{ path: "token", message: "invalid or expired" }]);
  return doc;
}

export function profileFields(p: ParticipantProfileInput) {
  return {
    fullName: p.fullName,
    studentId: p.studentId ?? "",
    university: p.university,
    universityKey: p.university.trim().toLowerCase(),
    department: p.department ?? "",
    batch: p.batch ?? "",
    phone: p.phone ?? "",
    participantCategory: p.participantCategory,
    tShirtSize: p.tShirtSize ?? null,
    dietaryPreference: p.dietaryPreference ?? "",
    accessibilityRequirements: p.accessibilityRequirements ?? "",
  };
}

/** Creates the account and (optionally) the participant profile in one transaction. */
export async function registerAccount(input: RegisterInput, requestId: string) {
  const normalizedEmail = normalizeEmail(input.email);
  // Hash outside the transaction: it is slow and the transaction callback may be retried.
  const passwordHash = input.password ? await hashPassword(input.password) : undefined;

  return withTransaction(async (session) => {
    if (await User.exists({ normalizedEmail }).session(session)) throw conflict("An account with this email already exists.", [{ path: "email", message: "already registered" }]);
    const [user] = await User.create(
      [{ name: input.name, email: input.email.trim(), normalizedEmail, passwordHash, primaryRole: "participant", accountStatus: "pendingVerification" }],
      { session },
    );
    let participantReference: string | null = null;
    let participantId: string | null = null;
    let registrationReference: string | null = null;
    if (input.participant) {
      const p = profileFields(input.participant);
      if (p.studentId && (await Participant.exists({ universityKey: p.universityKey, studentId: p.studentId }).session(session))) {
        throw conflict("This student ID is already registered for this university.", [{ path: "participant.studentId", message: "already registered" }]);
      }
      participantReference = await nextReference("participant", session);
      const [participant] = await Participant.create([{ userId: user._id, participantReference, ...p }], { session });
      participantId = String(participant._id);
      if (input.segments) {
        const reg = await createRegistration({ participantId: participant._id, segmentSlugs: input.segments, submit: true }, { userId: String(user._id), role: "participant", requestId }, session);
        registrationReference = reg.registrationReference;
        if (input.payment) await evidenceForRegistration(reg._id, input.payment, String(user._id), requestId, session);
      }
    }
    // Without a password, the verification link doubles as "set your password".
    await issueToken(user, passwordHash ? "emailVerification" : "staffInvite", session);
    await audit({ actorId: String(user._id), actorRole: "participant", action: "account.register", resourceType: "User", resourceId: String(user._id), requestId }, session);
    return { userId: String(user._id), participantId, participantReference, registrationReference, emailVerificationRequired: true };
  });
}

export async function verifyEmail(token: string) {
  await withTransaction(async (session) => {
    const t = await consumeToken(token, ["emailVerification"], session);
    await User.updateOne(
      { _id: t.userId },
      [{ $set: { emailVerifiedAt: { $ifNull: ["$emailVerifiedAt", "$$NOW"] }, accountStatus: { $cond: [{ $eq: ["$accountStatus", "pendingVerification"] }, "active", "$accountStatus"] } } }],
      { session, updatePipeline: true },
    );
    await afterEmailVerified(t.userId, session);
  });
}

/** A verified email can be the last missing condition for confirming a pending registration. */
async function afterEmailVerified(userId: Types.ObjectId, session: ClientSession) {
  const participant = await Participant.findOne({ userId }).session(session).select("_id").lean();
  if (!participant) return;
  const reg = await Registration.findOne({ participantId: participant._id, registrationStatus: "pending" }).session(session).select("_id").lean();
  if (reg) await tryAutoConfirm(reg._id, session);
}

/** Always succeeds from the caller's view, so it cannot be used to discover accounts. */
export async function resendVerification(email: string) {
  await withTransaction(async (session) => {
    const user = await User.findOne({ normalizedEmail: normalizeEmail(email), emailVerifiedAt: null, accountStatus: "pendingVerification" }).select("+passwordHash").session(session);
    if (user) await issueToken(user, user.passwordHash ? "emailVerification" : "staffInvite", session);
  });
}

/** Always succeeds from the caller's view. Suspended/disabled accounts receive nothing. */
export async function requestPasswordReset(email: string) {
  await withTransaction(async (session) => {
    const user = await User.findOne({ normalizedEmail: normalizeEmail(email), accountStatus: { $in: ["active", "pendingVerification"] } }).session(session);
    if (user) await issueToken(user, "passwordReset", session);
  });
}

/**
 * Sets a password from a reset or activation link. Proves inbox ownership, so it also verifies
 * the email, and it ends every existing session.
 */
export async function resetPassword(token: string, password: string, requestId: string) {
  const passwordHash = await hashPassword(password);
  await withTransaction(async (session) => {
    const t = await consumeToken(token, ["passwordReset", "staffInvite"], session);
    const user = await User.findOneAndUpdate(
      { _id: t.userId, accountStatus: { $in: ["active", "pendingVerification"] } },
      [{ $set: { passwordHash: { $literal: passwordHash }, emailVerifiedAt: { $ifNull: ["$emailVerifiedAt", "$$NOW"] }, accountStatus: "active", sessionVersion: { $add: ["$sessionVersion", 1] } } }],
      { session, returnDocument: "after", updatePipeline: true },
    );
    if (!user) throw invalid("This link is invalid or has expired.");
    await AuthToken.deleteMany({ userId: t.userId, purpose: "passwordReset", usedAt: null }, { session });
    await afterEmailVerified(t.userId, session);
    await audit({ actorId: String(t.userId), action: t.purpose === "staffInvite" ? "account.activate" : "account.password_reset", resourceType: "User", resourceId: String(t.userId), requestId }, session);
  });
}

export async function changePassword(userId: string, current: string, next: string, requestId: string) {
  const user = await User.findById(userId).select("+passwordHash").lean();
  if (!user) throw notFound("Account");
  if (!(await verifyPassword(user.passwordHash, current))) throw invalid("Your current password is incorrect.", [{ path: "currentPassword", message: "incorrect" }]);
  if (current === next) throw invalid("Choose a password different from your current one.", [{ path: "newPassword", message: "unchanged" }]);
  const passwordHash = await hashPassword(next);
  await withTransaction(async (session) => {
    await User.updateOne({ _id: userId }, { $set: { passwordHash }, $inc: { sessionVersion: 1 } }, { session });
    await audit({ actorId: userId, action: "account.password_change", resourceType: "User", resourceId: userId, requestId }, session);
  });
}

/** Signs the user out everywhere. */
export async function revokeSessions(userId: string, actorId: string, requestId: string, reason?: string) {
  await withTransaction(async (session) => {
    const r = await User.updateOne({ _id: userId }, { $inc: { sessionVersion: 1 } }, { session });
    if (!r.matchedCount) throw notFound("Account");
    await audit({ actorId, action: "account.sessions_revoked", resourceType: "User", resourceId: userId, reason, requestId }, session);
  });
}

export async function getMe(userId: string) {
  const [user, participant] = await Promise.all([
    User.findById(userId).select("name email primaryRole accountStatus emailVerifiedAt imageUrl lastLoginAt createdAt").lean(),
    Participant.findOne({ userId }).select("-__v").lean(),
  ]);
  if (!user) throw new AppError("UNAUTHENTICATED", "Please sign in to continue.");
  return { user, participant };
}
