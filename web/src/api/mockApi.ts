import type { Api, Comment, Member, NewTask, Project, Task, TaskPatch, User } from "../types";

interface Db {
  users: User[];
  projects: Project[];
  members: Member[];
  tasks: Task[];
  comments: Comment[];
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = "pm-site:mock-db:v1";
const ME = "u-sam";

const id = (prefix: string) =>
  `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
const now = () => new Date().toISOString();
const daysFromToday = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

export function seed(): Db {
  const t = now();
  const users: User[] = [
    { id: ME, name: "Sam", email: "sam@example.com" },
    { id: "u-demo", name: "Demo teammate", email: "demo@example.com" },
  ];
  const projects: Project[] = [
    { id: "p-pmsite", name: "PM site build", description: "Phases 1–4 of this app", ownerId: ME, createdAt: t },
    { id: "p-portfolio", name: "Portfolio refresh", description: "Reposition sdotmock.com toward SA work", ownerId: ME, createdAt: t },
  ];
  const members: Member[] = [
    { projectId: "p-pmsite", userId: ME, role: "owner", joinedAt: t },
    { projectId: "p-pmsite", userId: "u-demo", role: "member", joinedAt: t },
    { projectId: "p-portfolio", userId: ME, role: "owner", joinedAt: t },
  ];
  const mk = (
    projectId: string,
    title: string,
    status: Task["status"],
    priority: Task["priority"],
    due: number | null,
    order: number,
    assigneeId: string | null = ME,
  ): Task => ({
    id: id("t"),
    projectId,
    title,
    description: "",
    status,
    priority,
    assigneeId,
    dueDate: due === null ? null : daysFromToday(due),
    order,
    createdAt: t,
    updatedAt: t,
  });
  const tasks: Task[] = [
    mk("p-pmsite", "Scaffold React + Vite app", "done", "high", -2, 0),
    mk("p-pmsite", "Terraform: S3 + CloudFront + ACM", "in_progress", "high", 3, 0),
    mk("p-pmsite", "GitHub Actions deploy via OIDC", "in_progress", "high", 4, 1),
    mk("p-pmsite", "Route 53 alias for pm.sdotmock.com", "todo", "medium", 5, 0),
    mk("p-pmsite", "Cognito user pool (self-signup off)", "todo", "medium", 14, 1, null),
    mk("p-pmsite", "Write ADR-001: single-table DynamoDB", "review", "low", 7, 0, "u-demo"),
    mk("p-portfolio", "Draft PM site case-study page", "todo", "medium", 21, 0),
    mk("p-portfolio", "Add architecture diagram", "todo", "low", null, 1),
  ];
  return { users, projects, members, tasks, comments: [] };
}

function memoryStore(): KeyValueStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

export function createMockApi(store?: KeyValueStore, latencyMs = 120): Api {
  const kv: KeyValueStore =
    store ?? (typeof localStorage !== "undefined" ? localStorage : memoryStore());

  const load = (): Db => {
    try {
      const raw = kv.getItem(KEY);
      if (raw) return JSON.parse(raw) as Db;
    } catch {
      /* fall through to seed */
    }
    const db = seed();
    save(db);
    return db;
  };
  const save = (db: Db) => {
    try {
      kv.setItem(KEY, JSON.stringify(db));
    } catch {
      /* storage full or blocked: keep going in memory */
    }
  };
  const wait = <T,>(v: T) =>
    latencyMs > 0 ? new Promise<T>((r) => setTimeout(() => r(v), latencyMs)) : Promise.resolve(v);

  /** Same check the Phase 2 Lambda does: caller must be a member with a write role. */
  const requireRole = (db: Db, projectId: string, write: boolean) => {
    const m = db.members.find((x) => x.projectId === projectId && x.userId === ME);
    if (!m) throw new Error("403: not a member of this project");
    if (write && m.role === "viewer") throw new Error("403: viewers can't edit");
    return m;
  };

  return {
    currentUser: async () => wait(load().users.find((u) => u.id === ME)!),
    listUsers: async () => wait(load().users),

    listProjects: async () => {
      const db = load();
      const mine = new Set(db.members.filter((m) => m.userId === ME).map((m) => m.projectId));
      return wait(db.projects.filter((p) => mine.has(p.id)));
    },

    createProject: async (name, description = "") => {
      const db = load();
      const p: Project = { id: id("p"), name, description, ownerId: ME, createdAt: now() };
      db.projects.push(p);
      db.members.push({ projectId: p.id, userId: ME, role: "owner", joinedAt: p.createdAt });
      save(db);
      return wait(p);
    },

    listMembers: async (projectId) => {
      const db = load();
      requireRole(db, projectId, false);
      return wait(db.members.filter((m) => m.projectId === projectId));
    },

    listTasks: async (projectId) => {
      const db = load();
      requireRole(db, projectId, false);
      return wait(db.tasks.filter((t) => t.projectId === projectId));
    },

    createTask: async (input: NewTask) => {
      const db = load();
      requireRole(db, input.projectId, true);
      const status = input.status ?? "todo";
      const order = db.tasks.filter((t) => t.projectId === input.projectId && t.status === status).length;
      const t: Task = {
        id: id("t"),
        projectId: input.projectId,
        title: input.title.trim(),
        description: input.description ?? "",
        status,
        priority: input.priority ?? "medium",
        assigneeId: input.assigneeId ?? null,
        dueDate: input.dueDate ?? null,
        order,
        createdAt: now(),
        updatedAt: now(),
      };
      if (!t.title) throw new Error("400: title is required");
      db.tasks.push(t);
      save(db);
      return wait(t);
    },

    updateTask: async (projectId, taskId, patch: TaskPatch) => {
      const db = load();
      requireRole(db, projectId, true);
      const t = db.tasks.find((x) => x.id === taskId && x.projectId === projectId);
      if (!t) throw new Error("404: task not found");
      Object.assign(t, patch, { updatedAt: now() });
      save(db);
      return wait({ ...t });
    },

    deleteTask: async (projectId, taskId) => {
      const db = load();
      requireRole(db, projectId, true);
      db.tasks = db.tasks.filter((x) => !(x.id === taskId && x.projectId === projectId));
      db.comments = db.comments.filter((c) => c.taskId !== taskId);
      save(db);
      return wait(undefined);
    },

    listComments: async (_projectId, taskId) =>
      wait(
        load()
          .comments.filter((c) => c.taskId === taskId)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      ),

    addComment: async (_projectId, taskId, body) => {
      const db = load();
      const task = db.tasks.find((t) => t.id === taskId);
      if (!task) throw new Error("404: task not found");
      requireRole(db, task.projectId, false);
      const c: Comment = { id: id("c"), taskId, authorId: ME, body: body.trim(), createdAt: now() };
      if (!c.body) throw new Error("400: comment is empty");
      db.comments.push(c);
      save(db);
      return wait(c);
    },
  };
}

export function resetMockData(store?: KeyValueStore) {
  const kv = store ?? localStorage;
  kv.setItem(KEY, JSON.stringify(seed()));
}
