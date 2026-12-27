import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { api } from "../api";
import { STATUSES, type Comment, type Priority, type Task, type TaskPatch, type TaskStatus, type User } from "../types";

interface Props {
  task: Task;
  users: User[];
  editable: boolean;
  onClose: () => void;
  onSave: (patch: TaskPatch) => void;
  onDelete: () => void;
}

export function TaskDialog({ task, users, editable, onClose, onSave, onDelete }: Props) {
  const [draft, setDraft] = useState({
    title: task.title,
    description: task.description,
    status: task.status,
    priority: task.priority,
    assigneeId: task.assigneeId ?? "",
    dueDate: task.dueDate ?? "",
  });
  const [comments, setComments] = useState<Comment[]>([]);
  const [comment, setComment] = useState("");

  useEffect(() => {
    api.listComments(task.projectId, task.id).then(setComments).catch(() => setComments([]));
  }, [task.projectId, task.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim()) return;
    onSave({
      title: draft.title.trim(),
      description: draft.description,
      status: draft.status,
      priority: draft.priority,
      assigneeId: draft.assigneeId || null,
      dueDate: draft.dueDate || null,
    });
    onClose();
  };

  const postComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!comment.trim()) return;
    try {
      const c = await api.addComment(task.projectId, task.id, comment);
      setComments((cs) => [...cs, c]);
      setComment("");
    } catch (err) {
      window.alert(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="backdrop" onClick={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="Edit task" onClick={(e) => e.stopPropagation()}>
        <form onSubmit={save}>
          <input
            className="title-input"
            value={draft.title}
            disabled={!editable}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            aria-label="Title"
          />
          <div className="fields">
            <label>
              Status
              <select
                value={draft.status}
                disabled={!editable}
                onChange={(e) => setDraft({ ...draft, status: e.target.value as TaskStatus })}
              >
                {STATUSES.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </label>
            <label>
              Priority
              <select
                value={draft.priority}
                disabled={!editable}
                onChange={(e) => setDraft({ ...draft, priority: e.target.value as Priority })}
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </label>
            <label>
              Assignee
              <select
                value={draft.assigneeId}
                disabled={!editable}
                onChange={(e) => setDraft({ ...draft, assigneeId: e.target.value })}
              >
                <option value="">Unassigned</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </select>
            </label>
            <label>
              Due
              <input
                type="date"
                value={draft.dueDate}
                disabled={!editable}
                onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })}
              />
            </label>
          </div>
          <label className="block">
            Description
            <textarea
              rows={4}
              value={draft.description}
              disabled={!editable}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            />
          </label>
          <div className="actions">
            {editable && (
              <button
                type="button"
                className="danger"
                onClick={() => window.confirm("Delete this task?") && onDelete()}
              >
                Delete
              </button>
            )}
            <span className="spacer" />
            <button type="button" className="ghost" onClick={onClose}>Close</button>
            {editable && <button type="submit">Save</button>}
          </div>
        </form>

        <section className="comments">
          <h3>Comments</h3>
          {comments.length === 0 && <p className="empty">No comments yet.</p>}
          <ul>
            {comments.map((c) => (
              <li key={c.id}>
                <strong>{users.find((u) => u.id === c.authorId)?.name ?? "Someone"}</strong>{" "}
                <time>{new Date(c.createdAt).toLocaleString()}</time>
                <p>{c.body}</p>
              </li>
            ))}
          </ul>
          <form className="comment-form" onSubmit={postComment}>
            <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Write a comment" aria-label="Comment" />
            <button type="submit" disabled={!comment.trim()}>Post</button>
          </form>
        </section>
      </div>
    </div>
  );
}
