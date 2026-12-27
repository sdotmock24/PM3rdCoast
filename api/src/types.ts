// Shared shapes. Keep in step with web/src/types.ts.

export type Role = "owner" | "admin" | "member" | "viewer";
export type TaskStatus = "todo" | "in_progress" | "review" | "done";
export type Priority = "low" | "medium" | "high";

export const STATUSES: readonly TaskStatus[] = ["todo", "in_progress", "review", "done"];
export const PRIORITIES: readonly Priority[] = ["low", "medium", "high"];

export interface User {
  id: string;
  name: string;
  email: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  createdAt: string;
}

export interface Member {
  projectId: string;
  userId: string;
  role: Role;
  joinedAt: string;
}

export interface Task {
  id: string;
  projectId: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  assigneeId: string | null;
  dueDate: string | null;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface Comment {
  id: string;
  taskId: string;
  authorId: string;
  body: string;
  createdAt: string;
}

/** Who is calling, from the verified Cognito ID token. */
export interface Caller {
  sub: string;
  email: string;
  name: string;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
