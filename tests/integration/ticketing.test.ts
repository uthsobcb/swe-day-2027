import { formatReference } from "@/server/utils/identifiers";
import { randomUUID } from "node:crypto";
import { Types } from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import { CheckIn, Checkpoint, Entitlement, Registration, SegmentRegistration, Ticket } from "@/server/models";
import { applyAction } from "@/server/modules/registration/admin-registration.service";
import { applyTicketAction, getMyTicket } from "@/server/modules/ticket/ticket.service";
import { ticketPdf } from "@/server/modules/ticket/ticket-pdf";
import { confirm, searchForCheckIn, verify } from "@/server/modules/check-in/check-in.service";
import { buildGrants } from "@/server/security/authorization";
import type { Actor } from "@/server/security/authentication";
import type { Role } from "@/server/config/permissions";
import { resetDb } from "./db";
import { seedEvent, seedSegment, signUp } from "./fixtures";

const cp: Record<string, string> = {};
const admin = { userId: new Types.ObjectId().toHexString(), role: "eventAdmin" };
/** Volunteers are checkpoint-scoped: by default they hold every test checkpoint. */
const staff = (role: Role, checkpointIds: string[] = Object.values(cp)): Actor => ({
  userId: new Types.ObjectId().toHexString(), name: role, email: `${role}@example.com`, primaryRole: role, accountStatus: "active", emailVerified: true, roles: [role],
  grants: buildGrants([{ role, segmentIds: [], checkpointIds, permissions: [] }]),
});
const key = () => randomUUID();

let eventId: Types.ObjectId;
beforeEach(async () => {
  await resetDb();
  eventId = (await seedEvent())._id;
  const hack = await seedSegment(eventId, "hack", { approvalRequired: false });
  for (const c of <Record<string, unknown>[]>[
    { slug: "main", type: "entry" },
    { slug: "lab", type: "segment", segmentId: hack._id },
    { slug: "lunch", type: "resource", resourceType: "lunch" },
    { slug: "closed", type: "entry", closesAt: new Date(Date.now() - 1000) },
  ]) cp[c.slug as string] = String((await Checkpoint.create({ eventId, name: c.slug, ...c } as { eventId: Types.ObjectId; name: string; slug: string; type: "entry" }))._id);
});

/** A confirmed participant with a ticket, plus their QR payload. */
async function ticketed(segments: string[] = []) {
  const s = await signUp(segments, { verified: true });
  const reg = await Registration.findOne({ participantId: s.participant._id }).lean();
  await applyAction(String(reg!._id), "approve", undefined, admin);
  const t = (await getMyTicket(String(s.participant._id)))!;
  return { ...s, reg: reg!, ticket: t, qr: t.qrPayload! };
}

describe("ticket issuance", () => {
  it("issues one ticket on confirmation and stores only a hash plus ciphertext of the credential", async () => {
    const { ticket, qr, participant } = await ticketed();
    expect(ticket).toMatchObject({ ticketReference: formatReference("ticket", 1), status: "active", credentialVersion: 1 });
    expect(qr).toMatch(/^SWE27:[A-Za-z0-9_-]{43}$/);
    const raw = JSON.stringify(await Ticket.findOne({ participantId: participant._id }).lean());
    expect(raw).not.toContain(qr.slice(6));
    expect(await Ticket.countDocuments()).toBe(1);
  });

  it("does not issue a ticket for a pending registration", async () => {
    const s = await signUp(undefined, { verified: false });
    expect(await getMyTicket(String(s.participant._id))).toBeNull();
  });

  it("renders a PDF for an active ticket", async () => {
    const { participant } = await ticketed();
    const { bytes, filename } = await ticketPdf(String(participant._id));
    expect(Buffer.from(bytes).subarray(0, 5).toString()).toBe("%PDF-");
    expect(filename).toBe(`${formatReference("ticket", 1)}.pdf`);
  });
});

describe("verify and confirm", () => {
  it("verifies without recording, then records once; a second scan is ALREADY_CHECKED_IN", async () => {
    const { qr } = await ticketed();
    const vol = staff("checkInVolunteer");
    const v = await verify(vol, { credential: qr, checkpoint: "main" });
    expect(v).toMatchObject({ result: "VALID", recorded: false, participant: { fullName: expect.any(String) } });
    expect(v.participant).not.toHaveProperty("email");
    expect(await CheckIn.countDocuments()).toBe(0);
    await confirm(vol, { credential: qr, checkpoint: "main", idempotencyKey: key() });
    expect((await verify(vol, { credential: qr, checkpoint: "main" })).result).toBe("ALREADY_CHECKED_IN");
    await expect(confirm(vol, { credential: qr, checkpoint: "main", idempotencyKey: key() })).rejects.toMatchObject({ details: [{ message: "ALREADY_CHECKED_IN" }] });
  });

  it("replaying an idempotency key returns the original check-in", async () => {
    const { qr } = await ticketed();
    const vol = staff("checkInVolunteer");
    const k = key();
    const a = await confirm(vol, { credential: qr, checkpoint: "main", idempotencyKey: k });
    const b = await confirm(vol, { credential: qr, checkpoint: "main", idempotencyKey: k });
    expect(b).toMatchObject({ replayed: true, checkIn: { id: a.checkIn.id } });
    expect(await CheckIn.countDocuments()).toBe(1);
  });

  it("two volunteers scanning at once: exactly one entry is recorded", async () => {
    const { qr } = await ticketed();
    const out = await Promise.allSettled(Array.from({ length: 6 }, () => confirm(staff("checkInVolunteer"), { credential: qr, checkpoint: "main", idempotencyKey: key() })));
    expect(out.filter((o) => o.status === "fulfilled")).toHaveLength(1);
    expect(await CheckIn.countDocuments()).toBe(1);
  });

  it("lunch cannot be collected twice, even concurrently", async () => {
    const { qr, reg } = await ticketed();
    const out = await Promise.allSettled(Array.from({ length: 6 }, () => confirm(staff("resourceVolunteer"), { credential: qr, checkpoint: "lunch", idempotencyKey: key() })));
    expect(out.filter((o) => o.status === "fulfilled")).toHaveLength(1);
    expect(await Entitlement.findOne({ registrationId: reg._id, resourceType: "lunch" }).lean()).toMatchObject({ allocatedQuantity: 1, consumedQuantity: 1 });
    expect((await verify(staff("resourceVolunteer"), { credential: qr, checkpoint: "lunch" })).result).toBe("ALREADY_COLLECTED");
  });

  it("reissue revokes the old QR and keeps history and entitlements", async () => {
    const { qr, ticket, participant } = await ticketed();
    const vol = staff("resourceVolunteer");
    await confirm(vol, { credential: qr, checkpoint: "lunch", idempotencyKey: key() });
    await applyTicketAction(ticket.id, "reissue", "lost phone", admin);
    const fresh = (await getMyTicket(String(participant._id)))!;
    expect(fresh.credentialVersion).toBe(2);
    expect(fresh.qrPayload).not.toBe(qr);
    expect((await verify(vol, { credential: qr, checkpoint: "main" })).result).toBe("REVOKED_TICKET");
    expect((await verify(vol, { credential: fresh.qrPayload!, checkpoint: "lunch" })).result).toBe("ALREADY_COLLECTED");
    expect(fresh.checkIns).toHaveLength(1);
  });

  it("blocks suspended, cancelled, closed, ineligible and unknown", async () => {
    const vol = staff("checkInVolunteer");
    const a = await ticketed();
    expect((await verify(vol, { credential: a.qr, checkpoint: "closed" })).result).toBe("CHECKPOINT_CLOSED");
    expect((await verify(vol, { credential: a.qr, checkpoint: "lab" })).result).toBe("NOT_ELIGIBLE");
    expect((await verify(vol, { credential: "SWE27:" + "A".repeat(43), checkpoint: "main" })).result).toBe("INVALID_TICKET");
    expect((await verify(vol, { credential: "https://evil.example/x", checkpoint: "main" })).result).toBe("INVALID_TICKET");
    await applyTicketAction(a.ticket.id, "suspend", "investigating", admin);
    expect((await verify(vol, { credential: a.qr, checkpoint: "main" })).result).toBe("REVOKED_TICKET");
    await applyAction(String(a.reg._id), "cancel", "duplicate account", admin);
    expect((await Ticket.findById(a.ticket.id).lean())!.status).toBe("revoked");
    await expect(applyTicketAction(a.ticket.id, "reactivate", "oops", admin)).rejects.toThrow(/not confirmed/);
  });

  it("admits approved competitors at their segment checkpoint", async () => {
    const { qr, reg } = await ticketed(["hack"]);
    expect(await SegmentRegistration.countDocuments({ registrationId: reg._id, status: "approved" })).toBe(1);
    expect((await verify(staff("checkInVolunteer"), { credential: qr, checkpoint: "lab" })).result).toBe("VALID");
  });

  it("accepts a manual ticket reference from staff and records the method", async () => {
    const { ticket } = await ticketed();
    const vol = staff("checkInVolunteer");
    await confirm(vol, { credential: ticket.ticketReference, checkpoint: "main", idempotencyKey: key() });
    expect((await CheckIn.findOne().lean())!.verificationMethod).toBe("manual");
    expect((await searchForCheckIn(vol, "Participant"))[0]).toMatchObject({ ticketReference: ticket.ticketReference });
  });
});

describe("checkpoint access", () => {
  it("scopes volunteers to their checkpoints and refuses participants", async () => {
    const { qr } = await ticketed();
    const lunchOnly = staff("resourceVolunteer", [cp.lunch]);
    expect((await verify(lunchOnly, { credential: qr, checkpoint: "lunch" })).result).toBe("VALID");
    await expect(verify(lunchOnly, { credential: qr, checkpoint: "main" })).rejects.toMatchObject({ status: 403 });
    await expect(verify(staff("participant"), { credential: qr, checkpoint: "main" })).rejects.toMatchObject({ status: 403 });
    await expect(searchForCheckIn(staff("participant"), "Participant")).rejects.toMatchObject({ status: 403 });
  });
});
