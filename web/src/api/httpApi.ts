import { getIdToken } from "../auth";
import type { Api, Comment, Member, Project, Task, User } from "../types";

export class AuthError extends Error {}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = await getIdToken();
  if (!token) throw new AuthError("signed out");
  const res = await fetch(`/api${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401) throw new AuthError("session expired");
  if (!res.ok) {
    const msg = await res.json().then((j: { message?: string }) => j.message).catch(() => undefined);
    throw new Error(msg ? `${res.status}: ${msg}` : `request failed (${res.status})`);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

const p = encodeURIComponent;

export const httpApi: Api = {
  currentUser: () => call<User>("GET", "/me"),
  listUsers: () => call<User[]>("GET", "/users"),
  listProjects: () => call<Project[]>("GET", "/projects"),
  createProject: (name, description) => call<Project>("POST", "/projects", { name, description }),
  listMembers: (pid) => call<Member[]>("GET", `/projects/${p(pid)}/members`),
  listTasks: (pid) => call<Task[]>("GET", `/projects/${p(pid)}/tasks`),
  createTask: (input) => call<Task>("POST", `/projects/${p(input.projectId)}/tasks`, input),
  updateTask: (pid, tid, patch) => call<Task>("PATCH", `/projects/${p(pid)}/tasks/${p(tid)}`, patch),
  deleteTask: (pid, tid) => call<void>("DELETE", `/projects/${p(pid)}/tasks/${p(tid)}`),
  listComments: (pid, tid) => call<Comment[]>("GET", `/projects/${p(pid)}/tasks/${p(tid)}/comments`),
  addComment: (pid, tid, body) => call<Comment>("POST", `/projects/${p(pid)}/tasks/${p(tid)}/comments`, { body }),
};
