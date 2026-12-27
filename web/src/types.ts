// Mirrors the DynamoDB single-table items so Phase 2 can swap the mock API for the real one.

export type Role = "owner" | "admin" | "member" | "viewer";
export type TaskStatus = "todo" | "in_progress" | "review" | "done";
export type Priority = "low" | "medium" | "high";

export const STATUSES: { id: TaskStatus; label: string }[] = [
  { id: "todo", label: "To do" },
  { id: "in_progress", label: "In progress" },
  { id: "review", label: "Review" },
  { id: "done", label: "Done" },
];

export interface User {
  id: string;
  name: string;
  email: string;
}

export interface Project {
  id: string; // PK PROJECT#id / SK META
  name: string;
  description: string;
  ownerId: string;
  createdAt: string;
}

export interface Member {
  projectId: string; // PK PROJECT#id / SK MEMBER#userId
  userId: string;
  role: Role;
  joinedAt: string;
}

export interface Task {
  id: string; // PK PROJECT#id / SK TASK#id
  projectId: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  assigneeId: string | null; // GSI1 ASSIGNEE#userId
  dueDate: string | null; // GSI1 sort DUE#date (YYYY-MM-DD)
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface Comment {
  id: string; // PK TASK#id / SK COMMENT#time
  taskId: string;
  authorId: string;
  body: string;
  createdAt: string;
}

export type NewTask = Pick<Task, "projectId" | "title"> &
  Partial<Pick<Task, "description" | "status" | "priority" | "assigneeId" | "dueDate">>;

export type TaskPatch = Partial<
  Pick<Task, "title" | "description" | "status" | "priority" | "assigneeId" | "dueDate" | "order">
>;

/** What the UI talks to: the mock (local dev) or the HTTP API behind Cognito. */
export interface Api {
  currentUser(): Promise<User>;
  listUsers(): Promise<User[]>;
  listProjects(): Promise<Project[]>;
  createProject(name: string, description?: string): Promise<Project>;
  listMembers(projectId: string): Promise<Member[]>;
  listTasks(projectId: string): Promise<Task[]>;
  createTask(input: NewTask): Promise<Task>;
  updateTask(projectId: string, taskId: string, patch: TaskPatch): Promise<Task>;
  deleteTask(projectId: string, taskId: string): Promise<void>;
  listComments(projectId: string, taskId: string): Promise<Comment[]>;
  addComment(projectId: string, taskId: string, body: string): Promise<Comment>;
}

/** Role checks the Lambda will enforce in Phase 2; the UI uses the same rules to hide controls. */
export const can = {
  editTasks: (r: Role | undefined) => r === "owner" || r === "admin" || r === "member",
  manageMembers: (r: Role | undefined) => r === "owner" || r === "admin",
  comment: (r: Role | undefined) => r !== undefined,
};
