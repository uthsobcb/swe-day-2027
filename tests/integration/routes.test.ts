import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/server/security/authentication";
import { POST as createTeamRoute } from "@/app/api/v1/teams/route";
import { GET as getTeamRoute } from "@/app/api/v1/teams/[id]/route";
import { POST as flagRoute } from "@/app/api/v1/admin/teams/[id]/flag/route";
import { POST as draftRoute } from "@/app/api/v1/submissions/draft/route";
import { resetDb } from "./db";
import { seedEvent, seedSegment, signUp } from "./fixtures";
import { actor } from "./helpers";

// The HTTP layer with the session swapped for a fixed caller: CSRF, body parsing, status codes, envelopes.
const session = vi.hoisted(() => ({ actor: null as Actor | null }));
vi.mock("@/server/security/authentication", () => ({ getActor: async () => session.actor }));

const ORIGIN = { origin: "http://localhost:3000", "content-type": "application/json" };
const req = (method: string, path: string, body?: unknown, headers: Record<string, string> = ORIGIN) =>
  new Request(`http://localhost:3000/api/v1${path}`, { method, headers, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
const params = <P,>(p: P) => ({ params: Promise.resolve(p) });

let hackId: string;
beforeEach(async () => {
  await resetDb();
  session.actor = null;
  hackId = String((await seedSegment((await seedEvent())._id, "hack", { participationType: "team", submissionsOpen: true }))._id);
});

describe("team and submission routes", () => {
  it("enforces CSRF, sign-in and body validation before touching data", async () => {
    const leader = await signUp(["hack"]);
    expect((await createTeamRoute(req("POST", "/teams", { segment: "hack", name: "A" }, { "content-type": "application/json" }))).status).toBe(403);
    expect((await createTeamRoute(req("POST", "/teams", { segment: "hack", name: "A" }))).status).toBe(401);
    session.actor = actor(leader.userId);
    expect((await createTeamRoute(req("POST", "/teams", { segment: "hack", name: "A", extra: 1 }))).status).toBe(422);
    expect((await createTeamRoute(req("POST", "/teams", "{oops"))).status).toBe(400);
    expect((await draftRoute(req("POST", "/submissions/draft", { segment: "hack", answers: { x: "y".repeat(140_000) } }))).status).toBe(413);
  });

  it("creates a team, hides it from outsiders, and lets a scoped coordinator flag it", async () => {
    const leader = await signUp(["hack"]);
    session.actor = actor(leader.userId);
    const res = await createTeamRoute(req("POST", "/teams", { segment: "hack", name: "Byte Club", description: "" }));
    expect(res.status).toBe(201);
    const { data: team } = await res.json();
    expect(team).toMatchObject({ name: "Byte Club", joinCode: expect.stringMatching(/^JOIN-/) });
    expect(team).not.toHaveProperty("flag");

    session.actor = actor();
    expect((await getTeamRoute(req("GET", `/teams/${team.id}`), params({ id: team.id }))).status).toBe(404);
    session.actor = actor(leader.userId);
    expect((await flagRoute(req("POST", `/admin/teams/${team.id}/flag`, { reason: "Duplicate entry" }), params({ id: team.id }))).status).toBe(403);

    session.actor = actor(undefined, [{ role: "segmentCoordinator", segmentIds: [hackId] }]);
    expect((await flagRoute(req("POST", `/admin/teams/${team.id}/flag`, { reason: "Duplicate entry" }), params({ id: team.id }))).status).toBe(200);
    const staffView = await (await getTeamRoute(req("GET", `/teams/${team.id}`), params({ id: team.id }))).json();
    expect(staffView.data).toMatchObject({ joinCode: null, flag: { reason: "Duplicate entry" } });
    session.actor = actor(leader.userId);
    expect((await (await getTeamRoute(req("GET", `/teams/${team.id}`), params({ id: team.id }))).json()).data).not.toHaveProperty("flag");
  });
});
