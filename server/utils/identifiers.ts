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
  const [prefix, width] = FORMATS[kind];
  return prefix + String(c!.seq).padStart(width, "0");
}
