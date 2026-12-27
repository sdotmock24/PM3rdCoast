import { randomUUID } from "node:crypto";
import type { Repo } from "./repo";
import {
  HttpError,
  PRIORITIES,
  STATUSES,
  type Caller,
  type Comment,
  type Member,
  type Priority,
  type Project,
  type Task,
  type TaskStatus,
  type User,
} from "./types";

const now = () => new Date().toISOString();
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function str(v: unknown, field: string, max: number, required = false): string | undefined {
  if (v === undefined || v === null) {
    if (required) throw new HttpError(400, `${field} is required`);
    return undefined;
  }
  if (typeof v !== "string") throw new HttpError(400, `${field} must be a string`);
  const s = v.trim();
  if (required && !s) throw new HttpError(400, `${field} is required`);
  if (s.length > max) throw new HttpError(400, `${field} is longer than ${max} characters`);
  return s;
}

function oneOf<T extends string>(v: unknown, field: string, allowed: readonly T[]): T | undefined {
  if (v === undefined) return undefined;
  if (typeof v !== "string" || !allowed.includes(v as T)) {
    throw new HttpError(400, `${field} must be one of ${allowed.join(", ")}`);
  }
  return v as T;
}

function date(v: unknown, field: string): string | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  if (typeof v !== "string" || !DATE_RE.test(v)) throw new HttpError(400, `${field} must be YYYY-MM-DD`);
  return v;
}

function obj(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "JSON object body expected");
  return body as Record<string, unknown>;
}

/** Business rules and authorization. Every project-scoped call checks the caller's MEMBER# row. */
export class Service {
  constructor(
    private repo: Repo,
    private caller: Caller,
  ) {}

  private async requireMember(projectId: string, write = false): Promise<Member> {
    const m = await this.repo.getMember(projectId, this.caller.sub);
    // 404 rather than 403 for non-members, so project ids can't be probed.
    if (!m) throw new HttpError(404, "project not found");
    if (write && m.role === "viewer") throw new HttpError(403, "viewers can't edit");
    return m;
  }

  private async requireTask(projectId: string, taskId: string): Promise<Task> {
    const t = await this.repo.getTask(projectId, taskId);
    if (!t) throw new HttpError(404, "task not found");
    return t;
  }

  private async checkAssignee(projectId: string, assigneeId: string | null | undefined) {
    if (!assigneeId) return;
    if (!(await this.repo.getMember(projectId, assigneeId))) {
      throw new HttpError(400, "assignee must be a project member");
    }
  }

  /** Creates or refreshes the caller's profile from their token. */
  async me(): Promise<User> {
    const fresh: User = { id: this.caller.sub, email: this.caller.email, name: this.caller.name };
    const existing = await this.repo.getProfile(this.caller.sub);
    if (!existing || existing.email !== fresh.email || existing.name !== fresh.name) {
      await this.repo.putProfile(fresh);
    }
    return fresh;
  }

  /** Everyone who shares at least one project with the caller. */
  async users(): Promise<User[]> {
    const ids = await this.repo.listProjectIdsForUser(this.caller.sub);
    const memberLists = await Promise.all(ids.map((id) => this.repo.listMembers(id)));
    const userIds = [...new Set([this.caller.sub, ...memberLists.flat().map((m) => m.userId)])];
    return this.repo.getProfiles(userIds);
  }

  async projects(): Promise<Project[]> {
    const ids = await this.repo.listProjectIdsForUser(this.caller.sub);
    const ps = await this.repo.getProjects(ids);
    return ps.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async createProject(body: unknown): Promise<Project> {
    const b = obj(body);
    const t = now();
    const project: Project = {
      id: randomUUID(),
      name: str(b.name, "name", 100, true)!,
      description: str(b.description, "description", 1000) ?? "",
      ownerId: this.caller.sub,
      createdAt: t,
    };
    await this.repo.createProject(project, {
      projectId: project.id,
      userId: this.caller.sub,
      role: "owner",
      joinedAt: t,
    });
    return project;
  }

  async members(projectId: string): Promise<Member[]> {
    await this.requireMember(projectId);
    return this.repo.listMembers(projectId);
  }

  async tasks(projectId: string): Promise<Task[]> {
    await this.requireMember(projectId);
    return this.repo.listTasks(projectId);
  }

  async createTask(projectId: string, body: unknown): Promise<Task> {
    await this.requireMember(projectId, true);
    const b = obj(body);
    const status = oneOf<TaskStatus>(b.status, "status", STATUSES) ?? "todo";
    const assigneeId = (str(b.assigneeId, "assigneeId", 128) || null) as string | null;
    await this.checkAssignee(projectId, assigneeId);
    const existing = await this.repo.listTasks(projectId);
    const t = now();
    const task: Task = {
      id: randomUUID(),
      projectId,
      title: str(b.title, "title", 200, true)!,
      description: str(b.description, "description", 5000) ?? "",
      status,
      priority: oneOf<Priority>(b.priority, "priority", PRIORITIES) ?? "medium",
      assigneeId,
      dueDate: date(b.dueDate, "dueDate") ?? null,
      order: existing.filter((x) => x.status === status).length,
      createdAt: t,
      updatedAt: t,
    };
    await this.repo.putTask(task);
    return task;
  }

  async updateTask(projectId: string, taskId: string, body: unknown): Promise<Task> {
    await this.requireMember(projectId, true);
    const task = await this.requireTask(projectId, taskId);
    const b = obj(body);
    const next: Task = { ...task };
    if ("title" in b) next.title = str(b.title, "title", 200, true)!;
    if ("description" in b) next.description = str(b.description, "description", 5000) ?? "";
    if ("status" in b) next.status = oneOf<TaskStatus>(b.status, "status", STATUSES)!;
    if ("priority" in b) next.priority = oneOf<Priority>(b.priority, "priority", PRIORITIES)!;
    if ("dueDate" in b) next.dueDate = date(b.dueDate, "dueDate") ?? null;
    if ("order" in b) {
      if (typeof b.order !== "number" || !Number.isInteger(b.order) || b.order < 0) {
        throw new HttpError(400, "order must be a non-negative integer");
      }
      next.order = b.order;
    }
    if ("assigneeId" in b) {
      next.assigneeId = (str(b.assigneeId, "assigneeId", 128) || null) as string | null;
      await this.checkAssignee(projectId, next.assigneeId);
    }
    next.updatedAt = now();
    await this.repo.putTask(next);
    return next;
  }

  async deleteTask(projectId: string, taskId: string): Promise<void> {
    await this.requireMember(projectId, true);
    await this.requireTask(projectId, taskId);
    await this.repo.deleteTask(projectId, taskId);
  }

  async comments(projectId: string, taskId: string): Promise<Comment[]> {
    await this.requireMember(projectId);
    await this.requireTask(projectId, taskId);
    const cs = await this.repo.listComments(taskId);
    return cs.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async addComment(projectId: string, taskId: string, body: unknown): Promise<Comment> {
    await this.requireMember(projectId); // viewers may comment
    await this.requireTask(projectId, taskId);
    const b = obj(body);
    const c: Comment = {
      id: randomUUID(),
      taskId,
      authorId: this.caller.sub,
      body: str(b.body, "body", 4000, true)!,
      createdAt: now(),
    };
    await this.repo.putComment(c);
    return c;
  }
}
