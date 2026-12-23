import { useMemo, useState } from "react";
import { STATUSES, type Task, type User } from "../types";
import { dueLabel } from "./format";

type SortKey = "title" | "status" | "priority" | "dueDate";
const PRIO_RANK = { high: 0, medium: 1, low: 2 } as const;
const STATUS_RANK = Object.fromEntries(STATUSES.map((s, i) => [s.id, i])) as Record<Task["status"], number>;

interface Props {
  tasks: Task[];
  users: User[];
  onOpen: (taskId: string) => void;
}

export function TaskList({ tasks, users, onOpen }: Props) {
  const [sort, setSort] = useState<SortKey>("dueDate");

  const rows = useMemo(() => {
    const cmp: Record<SortKey, (a: Task, b: Task) => number> = {
      title: (a, b) => a.title.localeCompare(b.title),
      status: (a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status],
      priority: (a, b) => PRIO_RANK[a.priority] - PRIO_RANK[b.priority],
      dueDate: (a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"),
    };
    return [...tasks].sort(cmp[sort]);
  }, [tasks, sort]);

  if (tasks.length === 0) return <p className="empty">No tasks yet.</p>;

  const th = (key: SortKey, label: string) => (
    <th>
      <button className={`sort ${sort === key ? "active" : ""}`} onClick={() => setSort(key)}>
        {label}
      </button>
    </th>
  );

  return (
    <div className="table-wrap">
      <table className="tasks">
        <thead>
          <tr>
            {th("title", "Task")}
            {th("status", "Status")}
            {th("priority", "Priority")}
            <th>Assignee</th>
            {th("dueDate", "Due")}
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => {
            const due = dueLabel(t.dueDate, t.status);
            return (
              <tr key={t.id}>
                <td>
                  <button className="link" onClick={() => onOpen(t.id)}>
                    {t.title}
                  </button>
                </td>
                <td>{STATUSES.find((s) => s.id === t.status)?.label}</td>
                <td>
                  <span className={`prio prio-${t.priority}`}>{t.priority}</span>
                </td>
                <td>{users.find((u) => u.id === t.assigneeId)?.name ?? "—"}</td>
                <td className={due?.overdue ? "overdue" : ""}>{due?.text ?? "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
