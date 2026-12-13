import "server-only";
import { Types, type ClientSession } from "mongoose";
import { Notification, type NOTIFICATION_TYPES } from "@/server/models/notification.model";
import { Participant } from "@/server/models/participant.model";
import { Team } from "@/server/models/team.model";
import { notFound } from "@/server/utils/errors";

type Id = Types.ObjectId | string;
export type NotificationInput = {
  type: (typeof NOTIFICATION_TYPES)[number];
  title: string;
  message?: string;
  priority?: "normal" | "important" | "urgent";
  actionUrl?: string | null;
  resourceType?: string | null;
  resourceId?: string | null;
};

/**
 * Creates one notification per user. `key` makes it idempotent: a retried transaction or job
 * never notifies anyone twice. Runs inside the caller's transaction, so it commits with the change.
 */
export async function notify(userIds: Id[], key: string, n: NotificationInput, session?: ClientSession) {
  const ids = [...new Set(userIds.map(String))];
  if (!ids.length) return 0;
  // ponytail: one upsert per recipient; batch in chunks if an audience grows past ~20k.
  const r = await Notification.bulkWrite(
    ids.map((userId) => ({
      updateOne: {
        filter: { userId: new Types.ObjectId(userId), dedupeKey: key },
        update: { $setOnInsert: { type: n.type, title: n.title, message: n.message ?? "", priority: n.priority ?? "normal", actionUrl: n.actionUrl ?? null, resourceType: n.resourceType ?? null, resourceId: n.resourceId ?? null, readAt: null } },
        upsert: true,
      },
    })),
    { session, ordered: false },
  );
  return r.upsertedCount;
}

/** Users behind participants (and every member of their teams). */
export async function usersOfParticipants(participantIds: Id[], session?: ClientSession) {
  const ps = await Participant.find({ _id: { $in: participantIds } }).select("userId").session(session ?? null).lean();
  return ps.map((p) => p.userId);
}
export async function usersOfOwners(owners: { participantId?: Types.ObjectId | null; teamId?: Types.ObjectId | null }[], session?: ClientSession) {
  const teams = await Team.find({ _id: { $in: owners.map((o) => o.teamId).filter(Boolean) } }).select("members").session(session ?? null).lean();
  return usersOfParticipants([...owners.map((o) => o.participantId).filter((x): x is Types.ObjectId => !!x), ...teams.flatMap((t) => t.members.map((m) => m.participantId))], session);
}

const dto = (n: { _id: Types.ObjectId; type: string; title: string; message: string; priority: string; actionUrl?: string | null; readAt?: Date | null; createdAt?: Date }) => ({
  id: String(n._id), type: n.type, title: n.title, message: n.message, priority: n.priority, actionUrl: n.actionUrl ?? null, read: !!n.readAt, createdAt: n.createdAt,
});

/** Newest first. `before` (an id) pages through history. Only the caller's own rows. */
export async function listNotifications(userId: string, opts: { limit: number; before?: string; unread?: boolean }) {
  const q: Record<string, unknown> = { userId };
  if (opts.unread) q.readAt = null;
  if (opts.before && Types.ObjectId.isValid(opts.before)) q._id = { $lt: new Types.ObjectId(opts.before) };
  const rows = await Notification.find(q).sort({ _id: -1 }).limit(opts.limit + 1).lean();
  return { items: rows.slice(0, opts.limit).map(dto), nextBefore: rows.length > opts.limit ? String(rows[opts.limit - 1]._id) : null };
}

export const unreadCount = (userId: string) => Notification.countDocuments({ userId, readAt: null });

export async function markRead(userId: string, id: string) {
  if (!Types.ObjectId.isValid(id)) throw notFound("Notification");
  const r = await Notification.updateOne({ _id: id, userId, readAt: null }, { $set: { readAt: new Date() } });
  if (!r.matchedCount && !(await Notification.exists({ _id: id, userId }))) throw notFound("Notification");
}

export async function markAllRead(userId: string, ids?: string[]) {
  const r = await Notification.updateMany({ userId, readAt: null, ...(ids ? { _id: { $in: ids.filter((i) => Types.ObjectId.isValid(i)) } } : {}) }, { $set: { readAt: new Date() } });
  return { updated: r.modifiedCount };
}
