import { describe, expect, it } from "vitest";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import { route } from "./handler";
import { MemoryRepo } from "./memoryRepo";

type Claims = Record<string, string>;

function event(method: string, path: string, body?: unknown, claims: Claims = SAM) {
  return {
    rawPath: path,
    body: body === undefined ? undefined : JSON.stringify(body),
    isBase64Encoded: false,
    requestContext: {
      http: { method },
      authorizer: { jwt: { claims, scopes: [] } },
    },
  } as unknown as APIGatewayProxyEventV2WithJWTAuthorizer;
}

const SAM: Claims = { sub: "u-sam", email: "sam@example.com", name: "Sam" };
const PAT: Claims = { sub: "u-pat", email: "pat@example.com" };

async function call(repo: MemoryRepo, method: string, path: string, body?: unknown, claims?: Claims) {
  const r = await route(event(method, path, body, claims), repo);
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : undefined };
}

describe("api", () => {
  it("creates the caller's profile on /me", async () => {
    const repo = new MemoryRepo();
    const r = await call(repo, "GET", "/api/me");
    expect(r.status).toBe(200);
    expect(repo.profiles.get("u-sam")).toEqual({ id: "u-sam", email: "sam@example.com", name: "Sam" });
  });

  it("falls back to the email name when the token has no name", async () => {
    const repo = new MemoryRepo();
    const r = await call(repo, "GET", "/api/me", undefined, PAT);
    expect(r.body.name).toBe("pat");
  });

  it("runs the project and task lifecycle", async () => {
    const repo = new MemoryRepo();
    const p = await call(repo, "POST", "/api/projects", { name: "Launch" });
    expect(p.status).toBe(201);
    const pid = p.body.id;

    const list = await call(repo, "GET", "/api/projects");
    expect(list.body.map((x: { id: string }) => x.id)).toEqual([pid]);

    const t = await call(repo, "POST", `/api/projects/${pid}/tasks`, { title: " Write ADR ", assigneeId: "u-sam" });
    expect(t.status).toBe(201);
    expect(t.body.title).toBe("Write ADR");

    const up = await call(repo, "PATCH", `/api/projects/${pid}/tasks/${t.body.id}`, { status: "done", order: 2 });
    expect(up.body.status).toBe("done");

    const c = await call(repo, "POST", `/api/projects/${pid}/tasks/${t.body.id}/comments`, { body: "Shipped" });
    expect(c.status).toBe(201);
    const cs = await call(repo, "GET", `/api/projects/${pid}/tasks/${t.body.id}/comments`);
    expect(cs.body).toHaveLength(1);

    const del = await call(repo, "DELETE", `/api/projects/${pid}/tasks/${t.body.id}`);
    expect(del.status).toBe(204);
    expect(repo.comments).toHaveLength(0);
  });

  it("hides projects from non-members and blocks viewers from editing", async () => {
    const repo = new MemoryRepo();
    const pid = (await call(repo, "POST", "/api/projects", { name: "Private" })).body.id;

    expect((await call(repo, "GET", `/api/projects/${pid}/tasks`, undefined, PAT)).status).toBe(404);

    repo.members.push({ projectId: pid, userId: "u-pat", role: "viewer", joinedAt: "" });
    expect((await call(repo, "GET", `/api/projects/${pid}/tasks`, undefined, PAT)).status).toBe(200);
    expect((await call(repo, "POST", `/api/projects/${pid}/tasks`, { title: "x" }, PAT)).status).toBe(403);
  });

  it("validates input", async () => {
    const repo = new MemoryRepo();
    const pid = (await call(repo, "POST", "/api/projects", { name: "V" })).body.id;
    expect((await call(repo, "POST", "/api/projects", { name: "  " })).status).toBe(400);
    expect((await call(repo, "POST", `/api/projects/${pid}/tasks`, { title: "t", status: "nope" })).status).toBe(400);
    expect((await call(repo, "POST", `/api/projects/${pid}/tasks`, { title: "t", dueDate: "12/31" })).status).toBe(400);
    expect((await call(repo, "POST", `/api/projects/${pid}/tasks`, { title: "t", assigneeId: "u-stranger" })).status).toBe(400);
  });

  it("returns 404, 405 and 401 where it should", async () => {
    const repo = new MemoryRepo();
    expect((await call(repo, "GET", "/api/nope")).status).toBe(404);
    expect((await call(repo, "PUT", "/api/projects")).status).toBe(405);
    expect((await call(repo, "GET", "/api/me", undefined, {})).status).toBe(401);
  });
});
