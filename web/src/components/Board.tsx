import type { DragEvent } from "react";
import { useState } from "react";
import { STATUSES, type Task, type TaskPatch, type TaskStatus, type User } from "../types";
import { TaskCard } from "./TaskCard";

interface Props {
  tasks: Task[];
  users: User[];
  editable: boolean;
  onMove: (taskId: string, patch: TaskPatch) => void;
  onOpen: (taskId: string) => void;
}

// Native HTML5 drag-and-drop keeps Phase 1 dependency-free; swap for dnd-kit if you want touch drag.
export function Board({ tasks, users, editable, onMove, onOpen }: Props) {
  const [over, setOver] = useState<TaskStatus | null>(null);

  const drop = (status: TaskStatus, e: DragEvent) => {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData("text/plain");
    const task = tasks.find((t) => t.id === id);
    if (!task || task.status === status) return;
    const order = tasks.filter((t) => t.status === status).length;
    onMove(id, { status, order });
  };

  return (
    <div className="board">
      {STATUSES.map((col) => {
        const colTasks = tasks.filter((t) => t.status === col.id).sort((a, b) => a.order - b.order);
        return (
          <section
            key={col.id}
            className={`column ${over === col.id ? "over" : ""}`}
            onDragOver={(e) => {
              if (!editable) return;
              e.preventDefault();
              setOver(col.id);
            }}
            onDragLeave={() => setOver((o) => (o === col.id ? null : o))}
            onDrop={(e) => drop(col.id, e)}
            aria-label={col.label}
          >
            <h3>
              {col.label} <span className="count">{colTasks.length}</span>
            </h3>
            {colTasks.map((t) => (
              <TaskCard
                key={t.id}
                task={t}
                users={users}
                draggable={editable}
                onOpen={() => onOpen(t.id)}
                onMove={editable ? (status) => onMove(t.id, { status }) : undefined}
              />
            ))}
            {colTasks.length === 0 && <p className="empty">Nothing here</p>}
          </section>
        );
      })}
    </div>
  );
}
