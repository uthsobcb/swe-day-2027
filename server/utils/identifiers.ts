import type { ClientSession } from "mongoose";
import { Counter } from "@/server/models/counter.model";

const FORMATS = {
  participant: ["SWE-P-", 6],
  registration: ["SWE-R-", 6],
  ticket: ["SWE-T-", 6],
  payment: ["SWE-PAY-", 6],
  team: ["SWE-TEAM-", 4],
  submission: ["SWE-SUB-", 4],
  certificate: ["SWE-CERT-", 4],
} as const;
export type ReferenceKind = keyof typeof FORMATS;

/**
 * Human-readable reference from an atomic counter. Never a credential or proof of access.
 * Inside a transaction an aborted attempt may leave a gap; gaps are harmless.
 */
export async function nextReference(kind: ReferenceKind, session?: ClientSession): Promise<string> {
  const c = await Counter.findOneAndUpdate({ _id: kind }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after", session }).lean();
  return formatReference(kind, c!.seq);
}

// Coprime with every 9·10^k range, so seq -> number is a permutation: unique, no retries.
const SCRAMBLE = 611_953; // seq · SCRAMBLE stays far below 2^53, so plain numbers are exact
/**
 * The counter is scrambled so references don't reveal how many people registered (SWE-P-711953, not SWE-P-000001).
 * ponytail: a fixed permutation, not a secret; nothing relies on references being unguessable. Unique per kind
 * for the first 9·10^(width-1) values (900k participants, 9k teams); the unique indexes catch anything past that.
 */
export function formatReference(kind: ReferenceKind, seq: number): string {
  const [prefix, width] = FORMATS[kind];
  const low = 10 ** (width - 1);
  return prefix + String(low + ((seq * SCRAMBLE) % (9 * low)));
}
