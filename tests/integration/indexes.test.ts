import { beforeAll, describe, expect, it } from "vitest";
import { Types } from "mongoose";
import * as M from "@/server/models";
import { resetDb } from "./db";

/** Fails when a hot query would scan a whole collection. Add the query here when adding one. */
const id = new Types.ObjectId();
const now = new Date();
type Q = { find: () => { explain: (v: string) => Promise<unknown> } };
const HOT: [string, Q["find"]][] = [
  ["ticket by QR credential", () => M.Ticket.findOne({ credentialHash: "x" })],
  ["ticket by previous credential", () => M.Ticket.findOne({ previousCredentialHashes: "x" })],
  ["participant's registration", () => M.Registration.find({ participantId: id })],
  ["participant's segment registrations", () => M.SegmentRegistration.find({ participantId: id, status: { $in: ["pending", "approved"] } })],
  ["segment roster", () => M.SegmentRegistration.find({ segmentId: id, status: "approved" })],
  ["check-in duplicate guard", () => M.CheckIn.find({ registrationId: id, checkpointId: id })],
  ["recent scans at a checkpoint", () => M.CheckIn.find({ checkpointId: id }).sort({ verifiedAt: -1 }).limit(20)],
  ["notifications page", () => M.Notification.find({ userId: id }).sort({ _id: -1 }).limit(30)],
  ["unread count", () => M.Notification.find({ userId: id, readAt: null })],
  ["announcement feed", () => M.Announcement.find({ eventId: id, publicationStatus: "published" }).sort({ publishedAt: -1 })],
  ["due announcements", () => M.Announcement.find({ publicationStatus: "scheduled", scheduledAt: { $lte: now } })],
  ["teams a participant leads", () => M.Team.find({ leaderParticipantId: id })],
  ["teams a participant is in", () => M.Team.find({ "members.participantId": id })],
  ["segment submissions", () => M.Submission.find({ segmentId: id, status: { $in: ["submitted", "underReview"] } })],
  ["judge queue", () => M.JudgeAssignment.find({ judgeId: id, status: "active" })],
  ["submission's judges", () => M.JudgeAssignment.find({ submissionId: id, status: "active" })],
  ["submission's evaluations", () => M.Evaluation.find({ submissionId: id, status: "submitted" })],
  ["published result rows", () => M.Result.find({ segmentId: id, calculationVersion: 1 })],
  // Partial indexes on "$type: string" are only used when the query repeats that condition.
  ["certificate verification", () => M.Certificate.findOne({ verificationTokenHash: { $eq: "x", $type: "string" } })],
  ["team join code", () => M.Team.findOne({ joinCode: { $eq: "x", $type: "string" }, status: { $ne: "disbanded" } })],
  ["team name taken", () => M.Team.findOne({ segmentId: id, nameKey: { $eq: "x", $type: "string" } })],
  ["check-in retry", () => M.CheckIn.findOne({ idempotencyKey: { $eq: "x", $type: "string" } })],
  ["participant's certificates", () => M.Certificate.find({ participantId: id })],
  ["actor roles", () => M.RoleAssignment.find({ userId: id, revokedAt: null })],
  ["audience by role", () => M.RoleAssignment.find({ role: { $in: ["judge"] }, revokedAt: null })],
  ["outbox lease", () => M.Outbox.find({ nextAttemptAt: { $lte: now }, $or: [{ status: "pending" }, { status: "processing", lockedUntil: { $lt: now } }] }).sort({ nextAttemptAt: 1 })],
  ["payment by registration", () => M.Payment.findOne({ registrationId: id })],
  ["audit trail of a record", () => M.AuditLog.find({ resourceType: "Payment", resourceId: "x" }).sort({ timestamp: -1 })],
];

describe("indexes", () => {
  beforeAll(resetDb);
  it.each(HOT)("%s uses an index", async (_name, q) => {
    const plan = JSON.stringify(((await q().explain("queryPlanner")) as { queryPlanner: { winningPlan: unknown } }).queryPlanner.winningPlan);
    expect(plan).not.toContain("COLLSCAN");
  });
});
