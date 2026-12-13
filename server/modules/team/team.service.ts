import "server-only";
import { randomBytes } from "node:crypto";
import { Types, type ClientSession } from "mongoose";
import { env } from "@/server/config/env";
import { withTransaction } from "@/server/database/transaction";
import { enqueue } from "@/server/integrations/queue/outbox";
import { Participant } from "@/server/models/participant.model";
import { Segment } from "@/server/models/segment.model";
import { SEAT_HOLDING, SegmentRegistration } from "@/server/models/segment-registration.model";
import { Submission } from "@/server/models/submission.model";
import { STAFF_TEAM_STATUSES, Team } from "@/server/models/team.model";
import { TeamInvitation } from "@/server/models/team-invitation.model";
import { User, normalizeEmail } from "@/server/models/user.model";
import { audit } from "@/server/modules/audit/audit.service";
import { currentEvent } from "@/server/modules/event/event.service";
import { participantForUser } from "@/server/modules/participant/participant.service";
import { registerForSegment, type ActorRef } from "@/server/modules/registration/registration.service";
import { submissionDto } from "@/server/modules/submission/submission.service";
import type { Actor } from "@/server/security/authentication";
import { can, requireAuth, requirePermission, scopeOf } from "@/server/security/authorization";
import { conflict, forbidden, invalid, notFound } from "@/server/utils/errors";
import { nextReference } from "@/server/utils/identifiers";
import { escapeRegex, pagination } from "@/server/utils/pagination";
import { notify } from "@/server/modules/notification/notification.service";

type Id = Types.ObjectId | string;
type TeamDoc = NonNullable<Awaited<ReturnType<typeof loadTeam>>>;
type SegmentDoc = NonNullable<Awaited<ReturnType<typeof loadSegmentById>>>;

const loadTeam = (id: Id, s?: ClientSession) => Team.findById(id).session(s ?? null).lean();
const loadSegmentById = (id: Id, s?: ClientSession) => Segment.findById(id).session(s ?? null).lean();
const same = (a: Id | null | undefined, b: Id | null | undefined) => !!a && !!b && String(a) === String(b);

/* ───────── rules ───────── */

/** Teams exist only where organizers configured team participation. */
export const teamBased = (seg: Pick<SegmentDoc, "teamRequired" | "participationType">) =>
  seg.teamRequired === true || seg.participationType === "team" || seg.participationType === "both";

/** Membership is frozen once the segment's submission deadline passes or it has finished. */
export const teamsFrozen = (seg: Pick<SegmentDoc, "lifecycleStatus" | "submissionClosesAt">, now = new Date()) =>
  seg.lifecycleStatus === "completed" || seg.lifecycleStatus === "archived" || (!!seg.submissionClosesAt && now >= seg.submissionClosesAt);

function assertEditable(team: Pick<TeamDoc, "status">, seg: SegmentDoc) {
  if (team.status === "disbanded") throw notFound("Team");
  if (team.status === "locked") throw conflict("This team is locked by the organizers.");
  if (teamsFrozen(seg)) throw conflict(`Team changes are closed for ${seg.name}.`);
}

// 32 symbols without look-alikes (0/O, 1/I); 8 of them = 40 bits. Guessing is rate-limited per account.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const newJoinCode = () => "JOIN-" + Array.from(randomBytes(8), (b) => CODE_ALPHABET[b & 31]).join("");
const normalizeCode = (code: string) => code.trim().toUpperCase();

/* ───────── access ───────── */

/**
 * Loads a team the caller may see: a member's own team, or any team in a segment where they hold
 * team.manage. Everyone else gets 404, so team ids reveal nothing. `leader` also requires leadership.
 */
export async function requireTeamMembership(actorOrNull: Actor | null, id: string, opts: { leader?: boolean; memberOnly?: boolean } = {}) {
  const actor = requireAuth(actorOrNull);
  if (!Types.ObjectId.isValid(id)) throw notFound("Team");
  const team = await loadTeam(id);
  if (!team || team.status === "disbanded") throw notFound("Team");
  const participant = await Participant.findOne({ userId: actor.userId }).select("_id").lean();
  const member = team.members.find((m) => same(m.participantId, participant?._id));
  const staff = !opts.memberOnly && !opts.leader && can(actor, "team.manage", { segmentId: String(team.segmentId) });
  if (!member && !staff) throw notFound("Team");
  if (opts.leader && member?.role !== "leader") throw forbidden("Only the team leader can do this.");
  return { actor, team, participantId: participant?._id ?? null, isMember: !!member };
}

/* ───────── views ───────── */

/** Teams with names, pending invitations and the team's submission. The join code goes to members only. */
export async function teamDtos(teams: TeamDoc[], opts: { viewerParticipantId?: Id | null; staff?: boolean } = {}) {
  if (!teams.length) return [];
  const ids = teams.map((t) => t._id);
  const [invites, segs, subs] = await Promise.all([
    TeamInvitation.find({ teamId: { $in: ids }, status: "pending" }).lean(),
    Segment.find({ _id: { $in: teams.map((t) => t.segmentId) } }).select("slug").lean(),
    Submission.find({ teamId: { $in: ids }, ownerType: "team" }).lean(),
  ]);
  const people = await Participant.find({ _id: { $in: [...teams.flatMap((t) => t.members.map((m) => m.participantId)), ...invites.map((i) => i.participantId)] } })
    .select("fullName participantReference")
    .lean();
  const person = new Map(people.map((p) => [String(p._id), p]));
  const slug = new Map(segs.map((s) => [String(s._id), s.slug]));
  return teams.map((t) => {
    const isMember = t.members.some((m) => same(m.participantId, opts.viewerParticipantId));
    const sub = subs.find((s) => same(s.teamId, t._id));
    return {
      id: String(t._id),
      teamReference: t.teamReference,
      name: t.name,
      description: t.description,
      segment: slug.get(String(t.segmentId)) ?? "",
      leaderId: String(t.leaderParticipantId),
      joinCode: isMember ? t.joinCode : null,
      status: t.status,
      createdAt: t.createdAt,
      statusHistory: t.statusHistory,
      members: t.members.map((m) => ({
        participantId: String(m.participantId), role: m.role, joinedAt: m.joinedAt,
        name: person.get(String(m.participantId))?.fullName ?? "", participantReference: person.get(String(m.participantId))?.participantReference ?? "",
      })),
      invitations: invites.filter((i) => same(i.teamId, t._id)).map((i) => ({
        id: String(i._id), participantId: String(i.participantId), invitedBy: String(i.invitedBy), status: i.status, createdAt: i.createdAt,
        name: person.get(String(i.participantId))?.fullName ?? "",
      })),
      submission: sub ? submissionDto(sub, { staff: opts.staff }) : null,
      ...(opts.staff ? { flag: t.flag ?? null } : {}),
    };
  });
}
export type TeamDto = Awaited<ReturnType<typeof teamDtos>>[number];

export async function teamDto(team: TeamDoc, opts: Parameters<typeof teamDtos>[1] = {}) {
  return (await teamDtos([team], opts))[0];
}

/** The participant's active teams and their pending invitations. */
export async function myTeams(participantId: Id) {
  const [teams, invites] = await Promise.all([
    Team.find({ "members.participantId": participantId, status: { $ne: "disbanded" } }).sort({ createdAt: 1 }).lean(),
    TeamInvitation.find({ participantId, status: "pending" }).sort({ createdAt: -1 }).lean(),
  ]);
  const invitedTeams = await Team.find({ _id: { $in: invites.map((i) => i.teamId) }, status: { $ne: "disbanded" } }).lean();
  const invitedViews = new Map((await teamDtos(invitedTeams)).map((t) => [t.id, t]));
  return {
    teams: await teamDtos(teams, { viewerParticipantId: participantId }),
    invitations: invites
      .filter((i) => invitedViews.has(String(i.teamId)))
      .map((i) => ({ id: String(i._id), teamId: String(i.teamId), participantId: String(i.participantId), invitedBy: String(i.invitedBy), status: i.status, createdAt: i.createdAt, team: invitedViews.get(String(i.teamId))! })),
  };
}

/** What someone holding a join code sees before joining: names only, no references or code. */
export async function previewByCode(code: string) {
  const team = await Team.findOne({ joinCode: { $eq: normalizeCode(code), $type: "string" }, status: { $ne: "disbanded" } }).lean();
  if (!team) throw notFound("Team for that code");
  const [view] = await teamDtos([team]);
  return { ...view, members: view.members.map((m) => ({ ...m, participantReference: "" })), invitations: [], submission: null };
}

/* ───────── membership (all writes run in one transaction) ───────── */

/** Links the participant's segment registration to the team. This conditional update is the "one team per segment" guarantee. */
async function attach(participantId: Id, seg: SegmentDoc, teamId: Id, session: ClientSession) {
  const r = await SegmentRegistration.updateOne({ participantId, segmentId: seg._id, status: { $in: SEAT_HOLDING }, teamId: null }, { $set: { teamId } }, { session });
  if (r.modifiedCount) return;
  const sr = await SegmentRegistration.findOne({ participantId, segmentId: seg._id, status: { $in: SEAT_HOLDING } }).session(session).lean();
  throw sr ? conflict(`You're already in a team for ${seg.name}.`) : forbidden(`Register for ${seg.name} before joining a team.`);
}

const detach = (participantId: Id, segmentId: Id, teamId: Id, session: ClientSession) =>
  SegmentRegistration.updateOne({ participantId, segmentId, teamId }, { $set: { teamId: null } }, { session });

const history = (actor: ActorRef, from: string | undefined, to: string, reason?: string | null) => ({ at: new Date(), by: actor.userId ?? "system", from, to, reason: reason ?? undefined });
const auditTeam = (actor: ActorRef, action: string, teamId: Id, newState: unknown, session: ClientSession, reason?: string | null) =>
  audit({ actorId: actor.userId, actorRole: actor.role, action: `team.${action}`, resourceType: "Team", resourceId: String(teamId), newState, reason, requestId: actor.requestId }, session);

async function assertNameFree(segmentId: Id, name: string, session: ClientSession, exceptId?: Id) {
  const taken = await Team.exists({ segmentId, nameKey: { $eq: name.toLowerCase(), $type: "string" }, ...(exceptId ? { _id: { $ne: exceptId } } : {}) }).session(session);
  if (taken) throw conflict("That team name is taken in this segment.", [{ path: "name", message: "already in use" }]);
}

export async function createTeam(participantId: Id, input: { segment: string; name: string; description: string }, actor: ActorRef) {
  return withTransaction(async (session) => {
    const ev = await currentEvent(session);
    const seg = await Segment.findOne({ eventId: ev._id, slug: input.segment, publicationStatus: "published" }).session(session).lean();
    if (!seg) throw notFound("Segment");
    if (!teamBased(seg)) throw invalid(`${seg.name} is not a team segment.`);
    if (teamsFrozen(seg)) throw conflict(`Team changes are closed for ${seg.name}.`);
    await assertNameFree(seg._id, input.name, session);
    const _id = new Types.ObjectId();
    await attach(participantId, seg, _id, session);
    const now = new Date();
    await Team.create(
      [{
        _id, eventId: ev._id, segmentId: seg._id, teamReference: await nextReference("team", session), name: input.name, nameKey: input.name.toLowerCase(),
        description: input.description, leaderParticipantId: participantId, members: [{ participantId, role: "leader", joinedAt: now }],
        joinCode: newJoinCode(), statusHistory: [history(actor, undefined, "forming")],
      }],
      { session },
    );
    await auditTeam(actor, "create", _id, { segment: seg.slug, name: input.name }, session);
    return _id;
  });
}

/** Adds a member, registering them for the segment first if needed (eligibility, window and capacity apply). */
async function addMember(teamId: Id, participantId: Id, actor: ActorRef, session: ClientSession) {
  const team = await loadTeam(teamId, session);
  if (!team) throw notFound("Team");
  const seg = (await loadSegmentById(team.segmentId, session))!;
  assertEditable(team, seg);
  if (team.members.some((m) => same(m.participantId, participantId))) throw conflict("You're already in this team.");
  const registered = await SegmentRegistration.exists({ participantId, segmentId: seg._id, status: { $in: SEAT_HOLDING } }).session(session);
  if (!registered) await registerForSegment(String(participantId), seg.slug, actor, session);
  await attach(participantId, seg, team._id, session);
  // Capacity check and push in one conditional update: two simultaneous joins cannot overfill the team.
  const max = seg.maximumTeamSize;
  const r = await Team.updateOne(
    { _id: team._id, status: { $nin: ["locked", "disbanded"] }, ...(max ? { [`members.${max - 1}`]: { $exists: false } } : {}) },
    { $push: { members: { participantId, role: "member", joinedAt: new Date() } } },
    { session },
  );
  if (!r.modifiedCount) throw conflict("This team is full.");
  await TeamInvitation.updateMany({ teamId: team._id, participantId, status: "pending" }, { $set: { status: "accepted", respondedAt: new Date() } }, { session });
  await auditTeam(actor, "join", team._id, { participantId: String(participantId) }, session);
}

export async function joinByCode(participantId: Id, code: string, actor: ActorRef) {
  return withTransaction(async (session) => {
    const team = await Team.findOne({ joinCode: normalizeCode(code), status: { $ne: "disbanded" } }).session(session).select("_id").lean();
    if (!team) throw notFound("Team for that code");
    await addMember(team._id, participantId, actor, session);
    return team._id;
  });
}

/** Invite by email address or participant reference (SWE-P-…). Pending invitations count toward the team size. */
export async function inviteMember(team: TeamDoc, leaderId: Id, query: string, actor: ActorRef) {
  return withTransaction(async (session) => {
    const seg = (await loadSegmentById(team.segmentId, session))!;
    assertEditable(team, seg);
    const q = query.trim();
    const user = q.includes("@") ? await User.findOne({ normalizedEmail: normalizeEmail(q) }).select("_id").session(session).lean() : null;
    const invitee = await Participant.findOne(user ? { userId: user._id } : { participantReference: q.toUpperCase() }).select("_id fullName userId").session(session).lean();
    if (!invitee) throw notFound("Participant with that email or reference");
    if (team.members.some((m) => same(m.participantId, invitee._id))) throw conflict(`${invitee.fullName} is already in this team.`);
    if (await SegmentRegistration.exists({ participantId: invitee._id, segmentId: seg._id, teamId: { $ne: null } }).session(session)) {
      throw conflict(`${invitee.fullName} is already in another team for ${seg.name}.`);
    }
    const pending = await TeamInvitation.countDocuments({ teamId: team._id, status: "pending" }).session(session);
    if (seg.maximumTeamSize && team.members.length + pending >= seg.maximumTeamSize) throw conflict(`Teams in ${seg.name} are limited to ${seg.maximumTeamSize} members, counting pending invitations.`);
    if (await TeamInvitation.exists({ teamId: team._id, participantId: invitee._id, status: "pending" }).session(session)) throw conflict("An invitation is already pending.");
    const [inv] = await TeamInvitation.create([{ teamId: team._id, participantId: invitee._id, invitedBy: leaderId }], { session });
    await auditTeam(actor, "invite", team._id, { participantId: String(invitee._id) }, session);
    await notify([invitee.userId], `team-invite:${inv._id}`, { type: "team_invite", priority: "important", title: `Invitation to join ${team.name}`, message: `For ${seg.name}. Accept or decline it on the Teams page.`, actionUrl: "/portal/teams", resourceType: "TeamInvitation", resourceId: String(inv._id) }, session);
    const to = await User.findById(invitee.userId).select("email").session(session).lean();
    if (to?.email) {
      const vars = { name: invitee.fullName, team: team.name, segment: seg.name, url: `${env().APP_URL}/portal/teams` };
      await enqueue("email.send", { to: to.email, template: "teamInvitation", vars }, `email:team-invite:${inv._id}`, session);
    }
    return { id: String(inv._id), teamId: String(team._id), participantId: String(invitee._id), invitedBy: String(leaderId), status: inv.status, createdAt: inv.createdAt, name: invitee.fullName };
  });
}

export async function respondToInvitation(participantId: Id, invitationId: string, accept: boolean, actor: ActorRef) {
  if (!Types.ObjectId.isValid(invitationId)) throw notFound("Invitation");
  return withTransaction(async (session) => {
    const inv = await TeamInvitation.findOneAndUpdate(
      { _id: invitationId, participantId, status: "pending" },
      { $set: { status: accept ? "accepted" : "declined", respondedAt: new Date() } },
      { session, returnDocument: "after" },
    ).lean();
    if (!inv) throw notFound("Invitation");
    if (accept) await addMember(inv.teamId, participantId, actor, session);
    else await auditTeam(actor, "decline_invitation", inv.teamId, { participantId: String(participantId) }, session);
    return inv.teamId;
  });
}

async function removeFromTeam(team: TeamDoc, participantId: Id, action: "leave" | "remove_member", actor: ActorRef) {
  return withTransaction(async (session) => {
    const seg = (await loadSegmentById(team.segmentId, session))!;
    assertEditable(team, seg);
    if (same(team.leaderParticipantId, participantId)) throw conflict("The leader must transfer leadership or disband the team first.");
    const r = await Team.updateOne({ _id: team._id, "members.participantId": participantId }, { $pull: { members: { participantId } } }, { session });
    if (!r.modifiedCount) throw notFound("Team member");
    await detach(participantId, team.segmentId, team._id, session);
    await auditTeam(actor, action, team._id, { participantId: String(participantId) }, session);
  });
}

export const leaveTeam = (team: TeamDoc, participantId: Id, actor: ActorRef) => removeFromTeam(team, participantId, "leave", actor);
export const removeMember = (team: TeamDoc, participantId: string, actor: ActorRef) => {
  if (!Types.ObjectId.isValid(participantId)) throw notFound("Team member");
  return removeFromTeam(team, new Types.ObjectId(participantId), "remove_member", actor);
};

export async function transferLeadership(team: TeamDoc, newLeaderId: string, actor: ActorRef) {
  if (!team.members.some((m) => same(m.participantId, newLeaderId))) throw invalid("The new leader must be a team member.");
  return withTransaction(async (session) => {
    const members = team.members.map((m) => ({ ...m, role: same(m.participantId, newLeaderId) ? "leader" : "member" }));
    // Conditional on the leader we read, so two concurrent transfers cannot both apply.
    const r = await Team.updateOne(
      { _id: team._id, leaderParticipantId: team.leaderParticipantId, status: { $ne: "disbanded" } },
      { $set: { leaderParticipantId: newLeaderId, members }, $push: { statusHistory: history(actor, String(team.leaderParticipantId), String(newLeaderId), "leadership transferred") } },
      { session },
    );
    if (!r.modifiedCount) throw conflict("The team changed. Reload and try again.");
    await auditTeam(actor, "transfer_leadership", team._id, { from: String(team.leaderParticipantId), to: newLeaderId }, session);
  });
}

export async function updateTeam(team: TeamDoc, patch: { name?: string; description?: string }, actor: ActorRef) {
  return withTransaction(async (session) => {
    const seg = (await loadSegmentById(team.segmentId, session))!;
    assertEditable(team, seg);
    if (patch.name) await assertNameFree(team.segmentId, patch.name, session, team._id);
    await Team.updateOne({ _id: team._id }, { $set: { ...patch, ...(patch.name ? { nameKey: patch.name.toLowerCase() } : {}) } }, { session, runValidators: true });
    await auditTeam(actor, "update", team._id, patch, session);
  });
}

export async function disbandTeam(team: TeamDoc, actor: ActorRef) {
  return withTransaction(async (session) => {
    const seg = (await loadSegmentById(team.segmentId, session))!;
    assertEditable(team, seg);
    if (await Submission.exists({ teamId: team._id, status: { $ne: "draft" } }).session(session)) {
      throw conflict("A team with a submitted project can't be disbanded. Contact the organizers.");
    }
    const r = await Team.updateOne(
      { _id: team._id, status: { $ne: "disbanded" } },
      { $set: { status: "disbanded", nameKey: null, joinCode: null }, $push: { statusHistory: history(actor, team.status, "disbanded") } },
      { session },
    );
    if (!r.modifiedCount) throw notFound("Team");
    await SegmentRegistration.updateMany({ teamId: team._id }, { $set: { teamId: null } }, { session });
    await TeamInvitation.updateMany({ teamId: team._id, status: "pending" }, { $set: { status: "revoked", respondedAt: new Date() } }, { session });
    await auditTeam(actor, "disband", team._id, { members: team.members.map((m) => String(m.participantId)) }, session);
  });
}

/**
 * When a registration ends (cancelled, rejected, expired) its owner leaves every team. A departing
 * leader hands over to the longest-standing member; a team left empty is disbanded.
 */
export async function dropFromTeams(participantId: Id, session: ClientSession) {
  const teams = await Team.find({ "members.participantId": participantId, status: { $ne: "disbanded" } }).session(session).lean();
  for (const t of teams) {
    const rest = t.members.filter((m) => !same(m.participantId, participantId));
    const leader = same(t.leaderParticipantId, participantId) ? rest[0]?.participantId : t.leaderParticipantId;
    const update = rest.length
      ? { $set: { leaderParticipantId: leader, members: rest.map((m) => ({ ...m, role: same(m.participantId, leader) ? "leader" : "member" })) } }
      : { $set: { status: "disbanded", nameKey: null, joinCode: null }, $push: { statusHistory: history({ userId: null, role: "system" }, t.status, "disbanded", "last member's registration ended") } };
    await Team.updateOne({ _id: t._id }, update, { session });
    if (!rest.length) await TeamInvitation.updateMany({ teamId: t._id, status: "pending" }, { $set: { status: "revoked", respondedAt: new Date() } }, { session });
    await auditTeam({ userId: null, role: "system" }, "drop_member", t._id, { participantId: String(participantId), leader: leader && String(leader) }, session, "registration ended");
  }
  await SegmentRegistration.updateMany({ participantId, teamId: { $ne: null } }, { $set: { teamId: null } }, { session });
}

/* ───────── staff ───────── */

/** ?segment&status&q&page&pageSize&sort, limited to the segments the caller manages. */
export async function listTeamsAdmin(actor: Actor, params: URLSearchParams) {
  const scope = scopeOf(actor, "team.manage", "segmentIds");
  const page = pagination(params, ["createdAt", "name"], "-createdAt");
  const filter: Record<string, unknown> = { status: params.get("status") || { $ne: "disbanded" } };
  if (scope !== "all") filter.segmentId = { $in: scope };
  const slug = params.get("segment");
  if (slug) {
    const seg = await Segment.findOne({ slug }).select("_id").lean();
    filter.segmentId = seg && (scope === "all" || scope.includes(String(seg._id))) ? seg._id : null;
  }
  const q = params.get("q")?.trim();
  if (q) filter.$or = [{ name: { $regex: escapeRegex(q), $options: "i" } }, { teamReference: q.toUpperCase() }];
  const pid = params.get("participantId");
  if (pid) filter["members.participantId"] = Types.ObjectId.isValid(pid) ? pid : null;
  const [teams, total] = await Promise.all([Team.find(filter).sort(page.sort).skip(page.skip).limit(page.pageSize).lean(), Team.countDocuments(filter)]);
  return { rows: await teamDtos(teams, { staff: true }), meta: page.meta(total) };
}

export async function setTeamStatus(actorOrNull: Actor | null, id: string, status: (typeof STAFF_TEAM_STATUSES)[number], reason: string | null, requestId: string) {
  const { team } = await requireTeamMembership(actorOrNull, id);
  const actor = requirePermission(actorOrNull, "team.manage", { segmentId: String(team.segmentId) });
  const ref: ActorRef = { userId: actor.userId, role: actor.primaryRole, requestId };
  return withTransaction(async (session) => {
    const r = await Team.updateOne({ _id: team._id, status: team.status }, { $set: { status }, $push: { statusHistory: history(ref, team.status, status, reason) } }, { session });
    if (!r.modifiedCount) throw conflict("The team changed. Reload and try again.");
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: "team.set_status", resourceType: "Team", resourceId: id, previousState: { status: team.status }, newState: { status }, reason, requestId }, session);
  });
}

/** Staff-only flag; flagging again replaces the reason. */
export async function flagTeam(actorOrNull: Actor | null, id: string, reason: string, requestId: string) {
  const { team } = await requireTeamMembership(actorOrNull, id);
  const actor = requirePermission(actorOrNull, "team.manage", { segmentId: String(team.segmentId) });
  return withTransaction(async (session) => {
    await Team.updateOne({ _id: team._id }, { $set: { flag: { reason, by: actor.userId, at: new Date() } } }, { session });
    await audit({ actorId: actor.userId, actorRole: actor.primaryRole, action: "team.flag", resourceType: "Team", resourceId: id, previousState: { flag: team.flag?.reason ?? null }, newState: { flag: reason }, reason, requestId }, session);
  });
}

/** Participant routes: the caller's participant id plus an ActorRef for audit. */
export async function participantCaller(actor: Actor, requestId: string) {
  const p = await participantForUser(actor.userId);
  return { participantId: p._id, ref: { userId: actor.userId, role: "participant", requestId } satisfies ActorRef };
}
