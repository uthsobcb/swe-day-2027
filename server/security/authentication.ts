import "server-only";
import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { z } from "zod";
import { connectDb } from "@/server/database/connection";
import { User, normalizeEmail } from "@/server/models/user.model";
import { RoleAssignment } from "@/server/models/role-assignment.model";
import { verifyPassword } from "./password";
import { hit, LIMITS } from "./rate-limit";
import { clientIp } from "./request";
import { buildGrants, type Grant } from "./authorization";
import type { Role } from "@/server/config/permissions";
import { logger } from "@/server/utils/logger";

class RateLimited extends CredentialsSignin {
  code = "rate_limited";
}

const credentials = z.object({ email: z.string().max(254), password: z.string().min(1).max(256) });

const SESSION_MAX_AGE = 7 * 24 * 60 * 60;

/** Google's avatar URL, only if it really is one (it's rendered as an <img> for other users too). */
export function googlePicture(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 500) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && (u.hostname === "googleusercontent.com" || u.hostname.endsWith(".googleusercontent.com")) ? u.href : null;
  } catch {
    return null;
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  trustHost: true,
  session: { strategy: "jwt", maxAge: SESSION_MAX_AGE, updateAge: 60 * 60 },
  pages: { signIn: "/login", error: "/login" },
  logger: {
    // Failed sign-ins are expected traffic (already logged above without the email); keep the rest as JSON.
    error: (e) => e.name !== "CredentialsSignin" && logger.error("auth.js error", { error: { name: e.name, message: e.message } }),
    warn: (code) => logger.warn("auth.js warning", { code }),
    debug: () => undefined,
  },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(raw, request) {
        const parsed = credentials.safeParse(raw);
        if (!parsed.success) return null;
        await connectDb();
        const email = normalizeEmail(parsed.data.email);
        const [byIp, byAccount] = await Promise.all([hit(LIMITS.loginIp, clientIp(request)), hit(LIMITS.loginAccount, email)]);
        if (!byIp.ok || !byAccount.ok) throw new RateLimited();

        const user = await User.findOne({ normalizedEmail: email }).select("+passwordHash").lean();
        const ok = await verifyPassword(user?.passwordHash, parsed.data.password);
        if (!user || !ok) {
          logger.warn("login failed", { ip: clientIp(request) });
          return null;
        }
        if (user.accountStatus === "suspended" || user.accountStatus === "disabled") return null;
        await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
        return { id: String(user._id), name: user.name, email: user.email, sv: user.sessionVersion } as never;
      },
    }),
    // Existing accounts only, matched on the email Google has verified. New participants register
    // through the form (it collects their profile). Reads AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET.
    ...(process.env.AUTH_GOOGLE_ID ? [Google] : []),
  ],
  callbacks: {
    async signIn({ account, profile }) {
      if (account?.provider !== "google") return true;
      if (!profile?.email || profile.email_verified !== true) return "/login?error=google_unverified";
      await connectDb();
      const user = await User.findOne({ normalizedEmail: normalizeEmail(profile.email) }).select("accountStatus").lean();
      if (!user) return "/login?error=google_no_account";
      if (user.accountStatus === "suspended" || user.accountStatus === "disabled") return "/login?error=google_disabled";
      return true;
    },
    // The JWT carries identity + session version only. Roles and status are re-read per request.
    async jwt({ token, user, account, profile }) {
      if (account?.provider === "google" && profile?.email) {
        const u = await User.findOne({ normalizedEmail: normalizeEmail(profile.email) }).select("emailVerifiedAt accountStatus sessionVersion").lean();
        if (!u) return null;
        // Google proved the address, so it counts as email verification.
        const picture = googlePicture(profile.picture);
        await User.updateOne({ _id: u._id }, { $set: { lastLoginAt: new Date(), ...(picture ? { imageUrl: picture } : {}), ...(u.emailVerifiedAt ? {} : { emailVerifiedAt: new Date() }), ...(u.accountStatus === "pendingVerification" ? { accountStatus: "active" } : {}) } });
        token.uid = String(u._id);
        token.sv = u.sessionVersion;
        return token;
      }
      if (user) {
        token.uid = (user as { id: string }).id;
        token.sv = (user as unknown as { sv: number }).sv;
      }
      return token;
    },
    // uid/sv are not secrets; getActor() checks sv against the database on every request.
    session({ session, token }) {
      return { ...session, user: { ...session.user, id: token.uid as string }, sv: token.sv as number };
    },
  },
}));

export type Actor = {
  userId: string;
  name: string;
  email: string;
  primaryRole: Role;
  accountStatus: "active" | "pendingVerification";
  emailVerified: boolean;
  roles: Role[];
  grants: Grant[];
};

/**
 * The authenticated caller, read fresh from the database on every request: a suspended
 * account, a bumped session version, or a revoked/expired role takes effect immediately.
 * Returns null when signed out or the session is no longer valid.
 */
export async function getActor(): Promise<Actor | null> {
  const session = (await auth()) as { user?: { id?: string }; sv?: number } | null;
  const uid = session?.user?.id;
  if (!uid || !/^[a-f\d]{24}$/i.test(uid)) return null;
  const sv = session?.sv;
  await connectDb();
  const user = await User.findById(uid).select("name email primaryRole accountStatus emailVerifiedAt sessionVersion").lean();
  if (!user || user.sessionVersion !== sv) return null;
  if (user.accountStatus !== "active" && user.accountStatus !== "pendingVerification") return null;
  const now = new Date();
  const assignments = await RoleAssignment.find({ userId: user._id, revokedAt: null, $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] })
    .select("role segmentIds checkpointIds permissions")
    .lean();
  return {
    userId: String(user._id),
    name: user.name,
    email: user.email,
    primaryRole: user.primaryRole as Role,
    accountStatus: user.accountStatus,
    emailVerified: !!user.emailVerifiedAt,
    roles: [...new Set(assignments.map((a) => a.role as Role))],
    grants: buildGrants(
      assignments.map((a) => ({
        role: a.role as Role,
        segmentIds: a.segmentIds.map(String),
        checkpointIds: a.checkpointIds.map(String),
        permissions: a.permissions as never,
      })),
    ),
  };
}
