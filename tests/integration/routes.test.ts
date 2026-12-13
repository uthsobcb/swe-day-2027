import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/server/security/authentication";
import { POST as createTeamRoute } from "@/app/api/v1/teams/route";
import { GET as getTeamRoute } from "@/app/api/v1/teams/[id]/route";
import { POST as flagRoute } from "@/app/api/v1/admin/teams/[id]/flag/route";
import { POST as draftRoute } from "@/app/api/v1/submissions/draft/route";
import { POST as segmentActionRoute } from "@/app/api/v1/admin/segments/[id]/[...action]/route";
import { POST as paymentActionRoute } from "@/app/api/v1/admin/payments/[id]/[action]/route";
import { resetDb } from "./db";
import { seedEvent, seedSegment, signUp } from "./fixtures";
import { actor } from "./helpers";

// The HTTP layer with the session swapped for a fixed caller: CSRF, body parsing, status codes, envelopes.
const session = vi.hoisted(() => ({ actor: null as Actor | null }));
vi.mock("@/server/security/authentication", () => ({ getActor: async () => session.actor }));
// revalidateTag needs Next's request store, which plain vitest doesn't have.
vi.mock("@/server/modules/public/cached", () => ({ invalidatePublicContent: () => {} }));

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

  it("maps segment and payment action paths, with permission and reason checks", async () => {
    const act = (action: string[], body: unknown = { reason: null }) => segmentActionRoute(req("POST", `/admin/segments/hack/${action.join("/")}`, body), params({ id: "hack", action }));
    session.actor = actor(undefined, [{ role: "segmentCoordinator", segmentIds: [hackId] }]);
    expect((await act(["unpublish"])).status).toBe(403);
    expect((await act(["submissions", "close"])).status).toBe(422);
    expect((await act(["submissions", "close"], { reason: "Deadline reached" })).status).toBe(200);
    expect((await act(["teleport"])).status).toBe(404);
    session.actor = actor(undefined, [{ role: "eventAdmin" }]);
    const res = await act(["unpublish"]);
    expect((await res.json()).data).toMatchObject({ slug: "hack", publicationStatus: "draft" });

    session.actor = actor(undefined, [{ role: "financeManager" }]);
    const id = "0123456789abcdef01234567";
    expect((await paymentActionRoute(req("POST", `/admin/payments/${id}/reject`, {}), params({ id, action: "reject" }))).status).toBe(422);
    expect((await paymentActionRoute(req("POST", `/admin/payments/${id}/pay`, {}), params({ id, action: "pay" }))).status).toBe(404);
    expect((await paymentActionRoute(req("POST", `/admin/payments/${id}/verify`, {}), params({ id, action: "verify" }))).status).toBe(404);
  });
});
