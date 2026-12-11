import { hash, verify } from "@node-rs/argon2";

// OWASP Argon2id baseline: m=19 MiB, t=2, p=1.
const OPTS = { algorithm: 2 /* Argon2id (const enum, inlined for isolatedModules) */, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (pw: string) => hash(pw, OPTS);

let dummy: Promise<string> | undefined;

/** Always does the same amount of work, so a missing account takes as long as a wrong password. */
export async function verifyPassword(stored: string | null | undefined, pw: string): Promise<boolean> {
  if (!stored) {
    await verify(await (dummy ??= hashPassword("timing-equalizer")), pw).catch(() => false);
    return false;
  }
  return verify(stored, pw).catch(() => false);
}
