import type { TaskStatus } from "../types";

export function dueLabel(due: string | null, status: TaskStatus) {
  if (!due) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const d = new Date(`${due}T00:00:00`);
  const days = Math.round((d.getTime() - today.getTime()) / 86_400_000);
  const text =
    days === 0 ? "Today" : days === 1 ? "Tomorrow" : days === -1 ? "Yesterday" :
    d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return { text, overdue: days < 0 && status !== "done" };
}
