import { formatReference } from "@/server/utils/identifiers";
import { beforeEach, describe, expect, it } from "vitest";
import type { Types } from "mongoose";
import { AuditLog, Outbox, Segment, SegmentRegistration, Submission, Team, TeamInvitation } from "@/server/models";
import { withTransaction } from "@/server/database/transaction";
import { cancelRegistration, withdrawFromSegment } from "@/server/modules/registration/registration.service";
import { Registration } from "@/server/models";
import {
  createTeam, disbandTeam, flagTeam, inviteMember, joinByCode, leaveTeam, listTeamsAdmin, myTeams, previewByCode, removeMember, requireTeamMembership,
  respondToInvitation, setTeamStatus, transferLeadership, updateTeam,
} from "@/server/modules/team/team.service";
import { resetDb } from "./db";
import { seedEvent, seedSegment, signUp } from "./fixtures";
import { actor, ref } from "./helpers";

let eventId: Types.ObjectId;
let hackId: string;
beforeEach(async () => {
  await resetDb();
  eventId = (await seedEvent())._id;
  hackId = String((await seedSegment(eventId, "hack", { participationType: "team", maximumTeamSize: 3 }))._id);
  await seedSegment(eventId, "solo", { participationType: "individual" });
  await seedSegment(eventId, "other", { participationType: "team" });
});

async function leaderWithTeam(name = "Byte Club") {
  const leader = await signUp(["hack"]);
  const id = await createTeam(leader.participant._id, { segment: "hack", name, description: "" }, ref(leader.userId));
  return { leader, team: (await Team.findById(id).lean())! };
}

describe("creating teams", () => {
  it("makes the creator leader, links the segment registration and audits it", async () => {
    const { leader, team } = await leaderWithTeam();
    expect(team).toMatchObject({ teamReference: formatReference("team", 1), status: "forming", nameKey: "byte club" });
    expect(team.joinCode).toMatch(/^JOIN-[A-Z2-9]{8}$/);
    expect(team.members).toEqual([expect.objectContaining({ role: "leader" })]);
    expect((await SegmentRegistration.findOne({ participantId: leader.participant._id }).lean())!.teamId).toEqual(team._id);
    expect(await AuditLog.countDocuments({ action: "team.create" })).toBe(1);
  });

  it("refuses unregistered participants, individual segments, taken names and a second team", async () => {
    const outsider = await signUp(["solo"]);
    await expect(createTeam(outsider.participant._id, { segment: "hack", name: "X", description: "" }, ref(outsider.userId))).rejects.toMatchObject({ status: 403 });
    await expect(createTeam(outsider.participant._id, { segment: "solo", name: "X", description: "" }, ref(outsider.userId))).rejects.toMatchObject({ status: 422 });
    const { leader } = await leaderWithTeam("Taken");
    const other = await signUp(["hack"]);
    await expect(createTeam(other.participant._id, { segment: "hack", name: "TAKEN", description: "" }, ref(other.userId))).rejects.toMatchObject({ status: 409 });
    await expect(createTeam(leader.participant._id, { segment: "hack", name: "Second", description: "" }, ref(leader.userId))).rejects.toMatchObject({ status: 409 });
    expect(await Team.countDocuments()).toBe(1);
  });

  it("freezes membership once the submission deadline passes", async () => {
    const { team } = await leaderWithTeam();
    await Segment.updateOne({ _id: hackId }, { $set: { submissionClosesAt: new Date(Date.now() - 1000) } });
    const late = await signUp(["hack"]);
    await expect(joinByCode(late.participant._id, team.joinCode!, ref(late.userId))).rejects.toMatchObject({ status: 409 });
  });
});

describe("joining", () => {
  it("joins by code (case-insensitive) and registers an unregistered participant for the segment first", async () => {
    const { team } = await leaderWithTeam();
    const p = await signUp([]);
    await joinByCode(p.participant._id, team.joinCode!.toLowerCase(), ref(p.userId));
    const sr = await SegmentRegistration.findOne({ participantId: p.participant._id }).lean();
    expect(sr).toMatchObject({ status: "pending", teamId: team._id });
    expect((await Segment.findById(hackId).lean())!.reservedCount).toBe(2);
  });

  it("fills the last place for exactly one of several simultaneous joins", async () => {
    const { team } = await leaderWithTeam();
    const ps = await Promise.all([1, 2, 3, 4].map(() => signUp(["hack"])));
    const res = await Promise.allSettled(ps.map((p) => joinByCode(p.participant._id, team.joinCode!, ref(p.userId))));
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    expect((await Team.findById(team._id).lean())!.members).toHaveLength(3);
    expect(await SegmentRegistration.countDocuments({ teamId: team._id })).toBe(3);
  });

  it("keeps a participant to one team per segment, even when two joins race", async () => {
    const a = await leaderWithTeam("A");
    const b = await leaderWithTeam("B");
    const p = await signUp(["hack"]);
    const res = await Promise.allSettled([a, b].map(({ team }) => joinByCode(p.participant._id, team.joinCode!, ref(p.userId))));
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await Team.countDocuments({ "members.participantId": p.participant._id })).toBe(1);
  });

  it("invites by email or reference; pending invitations count toward the size", async () => {
    const { leader, team } = await leaderWithTeam();
    const [x, y, z] = await Promise.all([signUp(["hack"]), signUp(["hack"]), signUp(["hack"])]);
    const inv = await inviteMember(team, leader.participant._id, x.email.toUpperCase(), ref(leader.userId));
    await inviteMember(team, leader.participant._id, y.participant.participantReference.toLowerCase(), ref(leader.userId));
    await expect(inviteMember(team, leader.participant._id, z.email, ref(leader.userId))).rejects.toMatchObject({ status: 409 });
    await expect(inviteMember(team, leader.participant._id, "nobody@example.com", ref(leader.userId))).rejects.toMatchObject({ status: 404 });

    // Only the invitee can answer; anyone else gets 404.
    await expect(respondToInvitation(z.participant._id, inv.id, true, ref(z.userId))).rejects.toMatchObject({ status: 404 });
    await respondToInvitation(x.participant._id, inv.id, true, ref(x.userId));
    await expect(respondToInvitation(x.participant._id, inv.id, true, ref(x.userId))).rejects.toMatchObject({ status: 404 });
    const mine = await myTeams(y.participant._id);
    expect(mine.teams).toHaveLength(0);
    expect(mine.invitations[0].team.joinCode).toBeNull();
    await respondToInvitation(y.participant._id, mine.invitations[0].id, false, ref(y.userId));
    expect(await TeamInvitation.countDocuments({ status: "pending" })).toBe(0);
    expect((await Team.findById(team._id).lean())!.members).toHaveLength(2);
    const mail = await Outbox.find({ "payload.template": "teamInvitation" }).lean();
    expect(mail.map((m) => m.payload.to).sort()).toEqual([x.email, y.email].sort());
  });

  it("previews by code with names only", async () => {
    const { team } = await leaderWithTeam();
    const view = await previewByCode(team.joinCode!);
    expect(view).toMatchObject({ name: "Byte Club", joinCode: null, invitations: [], submission: null });
    expect(view.members[0].participantReference).toBe("");
    await expect(previewByCode("JOIN-NOPE0000")).rejects.toMatchObject({ status: 404 });
  });
});

describe("access", () => {
  it("returns 404 to outsiders and coordinators of other segments; members and scoped coordinators see the team", async () => {
    const { leader, team } = await leaderWithTeam();
    const otherId = String((await Segment.findOne({ slug: "other" }).lean())!._id);
    await expect(requireTeamMembership(actor(), String(team._id))).rejects.toMatchObject({ status: 404 });
    await expect(requireTeamMembership(actor(undefined, [{ role: "segmentCoordinator", segmentIds: [otherId] }]), String(team._id))).rejects.toMatchObject({ status: 404 });
    await expect(requireTeamMembership(actor(undefined, [{ role: "segmentCoordinator", segmentIds: [hackId] }]), String(team._id))).resolves.toMatchObject({ isMember: false });
    await expect(requireTeamMembership(actor(leader.userId), String(team._id), { leader: true })).resolves.toMatchObject({ isMember: true });

    const member = await signUp(["hack"]);
    await joinByCode(member.participant._id, team.joinCode!, ref(member.userId));
    await expect(requireTeamMembership(actor(member.userId), String(team._id), { leader: true })).rejects.toMatchObject({ status: 403 });
  });

  it("lists teams only inside the coordinator's scope", async () => {
    await leaderWithTeam();
    const otherId = String((await Segment.findOne({ slug: "other" }).lean())!._id);
    expect((await listTeamsAdmin(actor(undefined, [{ role: "segmentCoordinator", segmentIds: [otherId] }]), new URLSearchParams())).rows).toHaveLength(0);
    expect((await listTeamsAdmin(actor(undefined, [{ role: "segmentCoordinator", segmentIds: [hackId] }]), new URLSearchParams())).rows).toHaveLength(1);
    expect((await listTeamsAdmin(actor(undefined, [{ role: "segmentCoordinator", segmentIds: [otherId] }]), new URLSearchParams("segment=hack"))).rows).toHaveLength(0);
  });

  it("flags are staff-only and filter the admin list by member", async () => {
    const { leader, team } = await leaderWithTeam();
    const coord = actor(undefined, [{ role: "segmentCoordinator", segmentIds: [hackId] }]);
    await expect(flagTeam(actor(leader.userId), String(team._id), "x", "req")).rejects.toMatchObject({ status: 403 });
    await flagTeam(coord, String(team._id), "Suspicious duplicate", "req");
    const byMember = await listTeamsAdmin(coord, new URLSearchParams({ participantId: String(leader.participant._id) }));
    expect(byMember.rows).toEqual([expect.objectContaining({ id: String(team._id), flag: expect.objectContaining({ reason: "Suspicious duplicate" }) })]);
    expect((await listTeamsAdmin(coord, new URLSearchParams({ participantId: "nope" }))).rows).toHaveLength(0);
    expect((await myTeams(leader.participant._id)).teams[0]).not.toHaveProperty("flag");
    expect(await AuditLog.countDocuments({ action: "team.flag" })).toBe(1);
  });

  it("lets staff with team.manage set a status, and a locked team cannot change", async () => {
    const { leader, team } = await leaderWithTeam();
    await expect(setTeamStatus(actor(leader.userId), String(team._id), "approved", null, "req")).rejects.toMatchObject({ status: 403 });
    await setTeamStatus(actor(undefined, [{ role: "segmentCoordinator", segmentIds: [hackId] }]), String(team._id), "locked", "deadline", "req");
    const locked = (await Team.findById(team._id).lean())!;
    expect(locked.statusHistory.at(-1)).toMatchObject({ from: "forming", to: "locked", reason: "deadline" });
    await expect(updateTeam(locked, { name: "New" }, ref(leader.userId))).rejects.toMatchObject({ status: 409 });
  });
});

describe("leaving, transfer and disbanding", () => {
  it("leader must transfer before leaving; members leave and can then withdraw from the segment", async () => {
    const { leader, team } = await leaderWithTeam();
    const m = await signUp(["hack"]);
    await joinByCode(m.participant._id, team.joinCode!, ref(m.userId));
    await expect(withTransaction((s) => withdrawFromSegment(String(m.participant._id), "hack", null, ref(m.userId), s))).rejects.toMatchObject({ status: 409 });
    let t = (await Team.findById(team._id).lean())!;
    await expect(leaveTeam(t, leader.participant._id, ref(leader.userId))).rejects.toMatchObject({ status: 409 });

    await transferLeadership(t, String(m.participant._id), ref(leader.userId));
    t = (await Team.findById(team._id).lean())!;
    expect(String(t.leaderParticipantId)).toBe(String(m.participant._id));
    // A stale copy of the team cannot transfer again.
    await expect(transferLeadership(team, String(leader.participant._id), ref(leader.userId))).rejects.toMatchObject({ status: 409 });

    await leaveTeam(t, leader.participant._id, ref(leader.userId));
    expect((await SegmentRegistration.findOne({ participantId: leader.participant._id }).lean())!.teamId).toBeNull();
    await withTransaction((s) => withdrawFromSegment(String(leader.participant._id), "hack", null, ref(leader.userId), s));
  });

  it("removes a member, and disbanding frees the name and everyone's segment link", async () => {
    const { leader, team } = await leaderWithTeam();
    const [m, n] = await Promise.all([signUp(["hack"]), signUp(["hack"])]);
    await joinByCode(m.participant._id, team.joinCode!, ref(m.userId));
    await joinByCode(n.participant._id, team.joinCode!, ref(n.userId));
    await removeMember((await Team.findById(team._id).lean())!, String(n.participant._id), ref(leader.userId));
    await disbandTeam((await Team.findById(team._id).lean())!, ref(leader.userId));
    expect(await Team.findById(team._id).lean()).toMatchObject({ status: "disbanded", nameKey: null, joinCode: null });
    expect(await SegmentRegistration.countDocuments({ teamId: { $ne: null } })).toBe(0);
    await expect(requireTeamMembership(actor(leader.userId), String(team._id))).rejects.toMatchObject({ status: 404 });
    await createTeam(m.participant._id, { segment: "hack", name: "Byte Club", description: "" }, ref(m.userId));
  });

  it("a cancelled leader leaves the team: the next member leads, and an emptied team disbands", async () => {
    const { leader, team } = await leaderWithTeam();
    const m = await signUp(["hack"]);
    await joinByCode(m.participant._id, team.joinCode!, ref(m.userId));
    const cancel = async (pid: Types.ObjectId) => {
      const reg = (await Registration.findOne({ participantId: pid }).lean())!;
      await withTransaction((s) => cancelRegistration(String(reg._id), "test", ref(leader.userId), s));
    };
    await cancel(leader.participant._id);
    let t = (await Team.findById(team._id).lean())!;
    expect(String(t.leaderParticipantId)).toBe(String(m.participant._id));
    expect(t.members).toEqual([expect.objectContaining({ role: "leader" })]);
    expect((await SegmentRegistration.findOne({ participantId: leader.participant._id }).lean())!.teamId).toBeNull();
    await cancel(m.participant._id);
    t = (await Team.findById(team._id).lean())!;
    expect(t).toMatchObject({ status: "disbanded", nameKey: null });
  });

  it("cannot disband after the team submitted", async () => {
    const { leader, team } = await leaderWithTeam();
    await Submission.create({ eventId, segmentId: hackId, submissionReference: "SWE-SUB-9999", ownerType: "team", teamId: team._id, formVersion: 1, status: "submitted" });
    await expect(disbandTeam(team, ref(leader.userId))).rejects.toMatchObject({ status: 409 });
  });
});
