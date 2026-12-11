/**
 * Bootstraps the first super administrator. Refuses if one already exists.
 *
 *   ADMIN_PASSWORD='…' npm run admin:create -- --email you@diu.edu.bd --name "Your Name"
 *
 * Without ADMIN_PASSWORD a strong random password is generated and printed once.
 */
import { parseArgs } from "node:util";
import mongoose from "mongoose";
import { z } from "zod";
import { connectDb } from "@/server/database/connection";
import { withTransaction } from "@/server/database/transaction";
import { RoleAssignment } from "@/server/models/role-assignment.model";
import { User, normalizeEmail } from "@/server/models/user.model";
import { audit } from "@/server/modules/audit/audit.service";
import { hashPassword } from "@/server/security/password";
import { randomToken } from "@/server/security/token";

async function main() {
  const { values } = parseArgs({ options: { email: { type: "string" }, name: { type: "string" } } });
  const email = z.email().parse(values.email);
  const name = z.string().min(2).parse(values.name);
  const generated = !process.env.ADMIN_PASSWORD;
  const password = process.env.ADMIN_PASSWORD ?? randomToken(18);
  z.string().min(12, "ADMIN_PASSWORD must be at least 12 characters").parse(password);

  await connectDb();
  if (await RoleAssignment.exists({ role: "superAdmin", revokedAt: null })) throw new Error("A super administrator already exists. Use the staff panel to add more.");
  const passwordHash = await hashPassword(password);

  await withTransaction(async (session) => {
    const normalizedEmail = normalizeEmail(email);
    let user = await User.findOne({ normalizedEmail }).session(session);
    if (user) {
      user.set({ passwordHash, accountStatus: "active", emailVerifiedAt: user.emailVerifiedAt ?? new Date(), primaryRole: "superAdmin" });
      user.sessionVersion += 1;
      await user.save({ session });
    } else {
      [user] = await User.create([{ name, email, normalizedEmail, passwordHash, accountStatus: "active", emailVerifiedAt: new Date(), primaryRole: "superAdmin" }], { session });
    }
    await RoleAssignment.create([{ userId: user._id, role: "superAdmin" }], { session });
    await audit({ action: "staff.bootstrap_super_admin", resourceType: "User", resourceId: String(user._id), actorRole: "system" }, session);
  });

  console.log(`Super administrator ready: ${email}`);
  if (generated) console.log(`Generated password (shown once, change it after signing in): ${password}`);
  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error(e instanceof Error ? e.message : e);
  await mongoose.disconnect();
  process.exit(1);
});
