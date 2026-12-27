import { describe, expect, it } from "vitest";
import { createMockApi, type KeyValueStore } from "./mockApi";

const store = (): KeyValueStore => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
};

describe("mock api", () => {
  it("seeds projects the current user belongs to", async () => {
    const api = createMockApi(store(), 0);
    const projects = await api.listProjects();
    expect(projects.map((p) => p.id)).toContain("p-pmsite");
  });

  it("creates, moves and deletes a task", async () => {
    const api = createMockApi(store(), 0);
    const t = await api.createTask({ projectId: "p-pmsite", title: "  Test task  " });
    expect(t.title).toBe("Test task");
    expect(t.status).toBe("todo");

    const moved = await api.updateTask("p-pmsite", t.id, { status: "done" });
    expect(moved.status).toBe("done");

    await api.deleteTask("p-pmsite", t.id);
    const tasks = await api.listTasks("p-pmsite");
    expect(tasks.find((x) => x.id === t.id)).toBeUndefined();
  });

  it("rejects empty titles and non-member projects", async () => {
    const api = createMockApi(store(), 0);
    await expect(api.createTask({ projectId: "p-pmsite", title: "   " })).rejects.toThrow("400");
    await expect(api.listTasks("p-nope")).rejects.toThrow("403");
  });

  it("makes the creator owner of a new project", async () => {
    const api = createMockApi(store(), 0);
    const p = await api.createProject("New one");
    const members = await api.listMembers(p.id);
    expect(members).toEqual([expect.objectContaining({ userId: "u-sam", role: "owner" })]);
  });

  it("stores comments in order", async () => {
    const api = createMockApi(store(), 0);
    const [t] = await api.listTasks("p-pmsite");
    await api.addComment(t.projectId, t.id, "first");
    await api.addComment(t.projectId, t.id, "second");
    const cs = await api.listComments(t.projectId, t.id);
    expect(cs.map((c) => c.body)).toEqual(["first", "second"]);
  });
});
