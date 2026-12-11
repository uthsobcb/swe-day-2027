import type { ClientSession } from "mongoose";
import { AuditLog } from "@/server/models/audit-log.model";
import { redact } from "@/server/utils/logger";

export type AuditEntry = {
  actorId?: string | null;
  actorRole?: string;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  previousState?: unknown;
  newState?: unknown;
  reason?: string | null;
  requestId?: string | null;
};

/** Append an audit record. Pass the transaction session so it commits (or rolls back) with the change. */
export async function audit(entry: AuditEntry, session?: ClientSession) {
  await AuditLog.create(
    [
      {
        actorId: entry.actorId ?? null,
        actorRole: entry.actorRole ?? "system",
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId ?? null,
        previousState: entry.previousState === undefined ? null : redact(entry.previousState),
        newState: entry.newState === undefined ? null : redact(entry.newState),
        reason: entry.reason ?? null,
        requestId: entry.requestId ?? null,
      },
    ],
    { session },
  );
}
