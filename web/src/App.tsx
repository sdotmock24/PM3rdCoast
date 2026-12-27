import type { FormEvent } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, usingMock } from "./api";
import { AuthError } from "./api/httpApi";
import { signOut } from "./auth";
import { resetMockData } from "./api/mockApi";
import { Board } from "./components/Board";
import { TaskList } from "./components/TaskList";
import { TaskDialog } from "./components/TaskDialog";
import { can, type Member, type Project, type Task, type TaskPatch, type User } from "./types";

type View = "board" | "list" | "mine";

export default function App({ onSignedOut }: { onSignedOut: () => void }) {
  const [me, setMe] = useState<User | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [view, setView] = useState<View>("board");
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [navOpen, setNavOpen] = useState(false);

  const fail = (e: unknown) => {
    if (e instanceof AuthError) return onSignedOut();
    setError(e instanceof Error ? e.message : String(e));
  };

  useEffect(() => {
    Promise.all([api.currentUser(), api.listUsers(), api.listProjects()])
      .then(([u, us, ps]) => {
        setMe(u);
        setUsers(us);
        setProjects(ps);
        setProjectId((cur) => cur ?? ps[0]?.id ?? null);
      })
      .catch(fail);
  }, []);

  const refresh = useCallback(async () => {
    if (!projectId) return;
    try {
      const [ts, ms] = await Promise.all([api.listTasks(projectId), api.listMembers(projectId)]);
      setTasks(ts);
      setMembers(ms);
    } catch (e) {
      fail(e);
    }
  }, [projectId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const myRole = members.find((m) => m.userId === me?.id)?.role;
  const editable = can.editTasks(myRole);
  const project = projects.find((p) => p.id === projectId);
  const shownTasks = useMemo(
    () => (view === "mine" ? tasks.filter((t) => t.assigneeId === me?.id) : tasks),
    [tasks, view, me],
  );
  const openTask = tasks.find((t) => t.id === openTaskId) ?? null;

  const patchTask = async (taskId: string, patch: TaskPatch) => {
    if (!projectId) return;
    setTasks((ts) => ts.map((t) => (t.id === taskId ? { ...t, ...patch } : t))); // optimistic
    try {
      await api.updateTask(projectId, taskId, patch);
    } catch (e) {
      fail(e);
      void refresh();
    }
  };

  const addTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!projectId || !newTitle.trim()) return;
    try {
      await api.createTask({ projectId, title: newTitle, assigneeId: me?.id ?? null });
      setNewTitle("");
      void refresh();
    } catch (err) {
      fail(err);
    }
  };

  const addProject = async () => {
    const name = window.prompt("Project name");
    if (!name?.trim()) return;
    try {
      const p = await api.createProject(name.trim());
      setProjects((ps) => [...ps, p]);
      setProjectId(p.id);
    } catch (e) {
      fail(e);
    }
  };

  const deleteTask = async (taskId: string) => {
    if (!projectId) return;
    try {
      await api.deleteTask(projectId, taskId);
      setOpenTaskId(null);
      void refresh();
    } catch (e) {
      fail(e);
    }
  };

  return (
    <div className="app">
      <header className="topbar">
        <button className="icon nav-toggle" onClick={() => setNavOpen((o) => !o)} aria-label="Projects">
          ☰
        </button>
        <strong className="brand">PM</strong>
        <span className="project-name">{project?.name ?? "…"}</span>
        <nav className="views" aria-label="Views">
          {(["board", "list", "mine"] as View[]).map((v) => (
            <button key={v} className={view === v ? "active" : ""} onClick={() => setView(v)}>
              {v === "board" ? "Board" : v === "list" ? "List" : "My tasks"}
            </button>
          ))}
        </nav>
        <span className="me">{me?.name}</span>
      </header>

      <aside className={`sidebar ${navOpen ? "open" : ""}`}>
        <h2>Projects</h2>
        <ul>
          {projects.map((p) => (
            <li key={p.id}>
              <button
                className={p.id === projectId ? "active" : ""}
                onClick={() => {
                  setProjectId(p.id);
                  setNavOpen(false);
                }}
              >
                {p.name}
              </button>
            </li>
          ))}
        </ul>
        <button className="ghost" onClick={addProject}>
          + New project
        </button>
        {project && (
          <section className="members">
            <h2>Members</h2>
            <ul>
              {members.map((m) => (
                <li key={m.userId}>
                  {users.find((u) => u.id === m.userId)?.name ?? m.userId}
                  <span className={`role role-${m.role}`}>{m.role}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {usingMock ? (
          <p className="mock-note">
            Mock data (saved in this browser).{" "}
            <button
              className="link"
              onClick={() => {
                resetMockData();
                window.location.reload();
              }}
            >
              Reset
            </button>
          </p>
        ) : (
          <p className="mock-note">
            <button className="link" onClick={signOut}>
              Sign out
            </button>
          </p>
        )}
      </aside>

      <main className="main">
        {error && (
          <div className="error" role="alert">
            {error} <button className="link" onClick={() => setError(null)}>Dismiss</button>
          </div>
        )}
        {editable && (
          <form className="quick-add" onSubmit={addTask}>
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Add a task and press Enter"
              aria-label="New task title"
            />
            <button type="submit" disabled={!newTitle.trim()}>
              Add
            </button>
          </form>
        )}
        {view === "board" ? (
          <Board tasks={shownTasks} users={users} editable={editable} onMove={patchTask} onOpen={setOpenTaskId} />
        ) : (
          <TaskList tasks={shownTasks} users={users} onOpen={setOpenTaskId} />
        )}
      </main>

      {openTask && (
        <TaskDialog
          task={openTask}
          users={users.filter((u) => members.some((m) => m.userId === u.id))}
          editable={editable}
          onClose={() => setOpenTaskId(null)}
          onSave={(patch) => patchTask(openTask.id, patch)}
          onDelete={() => deleteTask(openTask.id)}
        />
      )}
    </div>
  );
}
