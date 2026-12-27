import type { Comment, Member, Project, Task, User } from "./types";

/** Storage port. DynamoRepo is the real one; MemoryRepo backs the unit tests. */
export interface Repo {
  getProfile(userId: string): Promise<User | null>;
  putProfile(user: User): Promise<void>;
  getProfiles(userIds: string[]): Promise<User[]>;

  listProjectIdsForUser(userId: string): Promise<string[]>;
  getProjects(projectIds: string[]): Promise<Project[]>;
  /** Writes the project, the owner's membership and the user→project link together. */
  createProject(project: Project, owner: Member): Promise<void>;

  getMember(projectId: string, userId: string): Promise<Member | null>;
  listMembers(projectId: string): Promise<Member[]>;

  listTasks(projectId: string): Promise<Task[]>;
  getTask(projectId: string, taskId: string): Promise<Task | null>;
  putTask(task: Task): Promise<void>;
  deleteTask(projectId: string, taskId: string): Promise<void>;

  listComments(taskId: string): Promise<Comment[]>;
  putComment(comment: Comment): Promise<void>;
}
