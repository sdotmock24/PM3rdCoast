import type {
  APIGatewayProxyEventV2WithJWTAuthorizer,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";
import { DynamoRepo } from "./dynamoRepo";
import type { Repo } from "./repo";
import { Service } from "./service";
import { HttpError, type Caller } from "./types";

type Event = APIGatewayProxyEventV2WithJWTAuthorizer;
type Result = APIGatewayProxyStructuredResultV2;

let repo: Repo | undefined; // reused across warm invocations

const json = (status: number, body?: unknown): Result => ({
  statusCode: status,
  headers: { "content-type": "application/json", "cache-control": "no-store" },
  body: body === undefined ? "" : JSON.stringify(body),
});

function callerFrom(event: Event): Caller {
  const c = event.requestContext.authorizer?.jwt?.claims ?? {};
  const sub = typeof c.sub === "string" ? c.sub : "";
  if (!sub) throw new HttpError(401, "unauthorized");
  const email = typeof c.email === "string" ? c.email : "";
  const name = typeof c.name === "string" && c.name ? c.name : email.split("@")[0] || "User";
  return { sub, email, name };
}

function parseBody(event: Event): unknown {
  if (!event.body) return {};
  const raw = event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : event.body;
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, "invalid JSON");
  }
}

type Route = [method: string, pattern: RegExp, run: (svc: Service, m: string[], e: Event) => Promise<unknown>];

const ID = "([A-Za-z0-9-]{1,64})";
const routes: Route[] = [
  ["GET", /^\/api\/me$/, (s) => s.me()],
  ["GET", /^\/api\/users$/, (s) => s.users()],
  ["GET", /^\/api\/projects$/, (s) => s.projects()],
  ["POST", /^\/api\/projects$/, (s, _m, e) => s.createProject(parseBody(e))],
  ["GET", new RegExp(`^/api/projects/${ID}/members$`), (s, m) => s.members(m[1])],
  ["GET", new RegExp(`^/api/projects/${ID}/tasks$`), (s, m) => s.tasks(m[1])],
  ["POST", new RegExp(`^/api/projects/${ID}/tasks$`), (s, m, e) => s.createTask(m[1], parseBody(e))],
  ["PATCH", new RegExp(`^/api/projects/${ID}/tasks/${ID}$`), (s, m, e) => s.updateTask(m[1], m[2], parseBody(e))],
  ["DELETE", new RegExp(`^/api/projects/${ID}/tasks/${ID}$`), (s, m) => s.deleteTask(m[1], m[2])],
  ["GET", new RegExp(`^/api/projects/${ID}/tasks/${ID}/comments$`), (s, m) => s.comments(m[1], m[2])],
  ["POST", new RegExp(`^/api/projects/${ID}/tasks/${ID}/comments$`), (s, m, e) => s.addComment(m[1], m[2], parseBody(e))],
];

export async function route(event: Event, r: Repo): Promise<Result> {
  try {
    const method = event.requestContext.http.method;
    const path = event.rawPath.replace(/\/+$/, "") || "/";
    let pathMatched = false;
    for (const [m, re, run] of routes) {
      const match = path.match(re);
      if (!match) continue;
      pathMatched = true;
      if (m !== method) continue;
      const svc = new Service(r, callerFrom(event));
      const out = await run(svc, match, event);
      return out === undefined ? json(204) : json(method === "POST" ? 201 : 200, out);
    }
    throw new HttpError(pathMatched ? 405 : 404, pathMatched ? "method not allowed" : "not found");
  } catch (err) {
    if (err instanceof HttpError) return json(err.status, { message: err.message });
    console.error(JSON.stringify({ msg: "unhandled", error: String(err), stack: (err as Error)?.stack }));
    return json(500, { message: "internal error" });
  }
}

export async function handler(event: Event): Promise<Result> {
  repo ??= new DynamoRepo(process.env.TABLE_NAME!);
  return route(event, repo);
}
