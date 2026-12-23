import { STATUSES, type Task, type TaskStatus, type User } from "../types";
import { dueLabel } from "./format";

interface Props {
  task: Task;
  users: User[];
  draggable: boolean;
  onOpen: () => void;
  onMove?: (status: TaskStatus) => void;
}

export function TaskCard({ task, users, draggable, onOpen, onMove }: Props) {
  const assignee = users.find((u) => u.id === task.assigneeId);
  const due = dueLabel(task.dueDate, task.status);
  return (
    <article
      className={`card prio-${task.priority}`}
      draggable={draggable}
      onDragStart={(e) => e.dataTransfer.setData("text/plain", task.id)}
    >
      <button className="card-title" onClick={onOpen}>
        {task.title}
      </button>
      <div className="card-meta">
        <span className={`prio prio-${task.priority}`}>{task.priority}</span>
        {due && <span className={`due ${due.overdue ? "overdue" : ""}`}>{due.text}</span>}
        {assignee && (
          <span className="avatar" title={assignee.name}>
            {assignee.name.slice(0, 1)}
          </span>
        )}
      </div>
      {onMove && (
        // Touch devices don't fire HTML5 drag events, so give them a status picker.
        <select
          className="move"
          value={task.status}
          onChange={(e) => onMove(e.target.value as TaskStatus)}
          aria-label="Move to"
        >
          {STATUSES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      )}
    </article>
  );
}
