import type { Repo } from "./repo";
import type { Comment, Member, Project, Task, User } from "./types";

/** In-memory Repo for unit tests. */
export class MemoryRepo implements Repo {
  profiles = new Map<string, User>();
  projects = new Map<string, Project>();
  members: Member[] = [];
  tasks = new Map<string, Task>();
  comments: Comment[] = [];

  async getProfile(id: string) {
    return this.profiles.get(id) ?? null;
  }
  async putProfile(u: User) {
    this.profiles.set(u.id, { ...u });
  }
  async getProfiles(ids: string[]) {
    return ids.flatMap((id) => (this.profiles.has(id) ? [this.profiles.get(id)!] : []));
  }
  async listProjectIdsForUser(uid: string) {
    return this.members.filter((m) => m.userId === uid).map((m) => m.projectId);
  }
  async getProjects(ids: string[]) {
    return ids.flatMap((id) => (this.projects.has(id) ? [this.projects.get(id)!] : []));
  }
  async createProject(p: Project, owner: Member) {
    this.projects.set(p.id, { ...p });
    this.members.push({ ...owner });
  }
  async getMember(pid: string, uid: string) {
    return this.members.find((m) => m.projectId === pid && m.userId === uid) ?? null;
  }
  async listMembers(pid: string) {
    return this.members.filter((m) => m.projectId === pid);
  }
  async listTasks(pid: string) {
    return [...this.tasks.values()].filter((t) => t.projectId === pid);
  }
  async getTask(pid: string, tid: string) {
    const t = this.tasks.get(tid);
    return t && t.projectId === pid ? { ...t } : null;
  }
  async putTask(t: Task) {
    this.tasks.set(t.id, { ...t });
  }
  async deleteTask(_pid: string, tid: string) {
    this.tasks.delete(tid);
    this.comments = this.comments.filter((c) => c.taskId !== tid);
  }
  async listComments(tid: string) {
    return this.comments.filter((c) => c.taskId === tid);
  }
  async putComment(c: Comment) {
    this.comments.push({ ...c });
  }
}
