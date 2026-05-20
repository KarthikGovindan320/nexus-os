"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { useParams } from "next/navigation";
import {
  Plus,
  X,
  Trash2,
  Calendar,
  Flag,
  User,
  Tag,
  ChevronDown,
  MessageSquare,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  closestCorners,
  type DragStartEvent,
  type DragEndEvent,
  type DragOverEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { api } from "@/lib/api";
import { useWorkspaceStore } from "@/stores/workspace";
import { useUndoStore } from "@/stores/undo";

interface Task {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: "critical" | "high" | "medium" | "low" | "none";
  assignee_user_id: string | null;
  assignee_display_name: string | null;
  assignee_avatar_color: string | null;
  due_date: string | null;
  labels: string[];
  created_at: string;
}

interface TaskComment {
  id: string;
  task_id: string;
  user_id: string;
  content: string;
  created_at: string;
}

interface Column {
  id: string;
  label: string;
  color: string;
}

const DEFAULT_COLUMNS: Column[] = [
  { id: "todo", label: "To Do", color: "var(--bg-overlay)" },
  { id: "in_progress", label: "In Progress", color: "hsl(38 85% 55%)" },
  { id: "in_review", label: "In Review", color: "var(--accent)" },
  { id: "done", label: "Done", color: "var(--success)" },
  { id: "cancelled", label: "Cancelled", color: "var(--text-disabled, hsl(0 0% 45%))" },
];

const COLUMN_COLORS = [
  "hsl(210 60% 55%)",
  "hsl(280 50% 55%)",
  "hsl(160 50% 45%)",
  "hsl(340 60% 55%)",
  "hsl(30 70% 55%)",
  "hsl(190 60% 45%)",
];

const priorities: { id: string; label: string; color: string }[] = [
  { id: "critical", label: "Critical", color: "hsl(0 65% 55%)" },
  { id: "high", label: "High", color: "hsl(20 80% 55%)" },
  { id: "medium", label: "Medium", color: "hsl(38 85% 55%)" },
  { id: "low", label: "Low", color: "hsl(210 50% 60%)" },
  { id: "none", label: "None", color: "var(--text-tertiary)" },
];

function getInitials(name: string): string {
  return name.split(" ").map((n) => n[0]).join("").slice(0, 2);
}

function isDueOverdue(date: string | null): boolean {
  if (!date) return false;
  return new Date(date) < new Date(new Date().toDateString());
}

function formatDue(date: string | null): string {
  if (!date) return "";
  const d = new Date(date);
  const today = new Date(new Date().toDateString());
  const diff = Math.round((d.getTime() - today.getTime()) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function TaskCardContent({ task }: { task: Task }) {
  const overdue = isDueOverdue(task.due_date);
  return (
    <>
      <div className="k-card-title">{task.title}</div>
      {task.labels.length > 0 && (
        <div className="k-card-labels">
          {task.labels.map((l) => (
            <span key={l} className="k-label">{l}</span>
          ))}
        </div>
      )}
      <div className="k-card-meta">
        <div className="left">
          <span className={`prio prio-${task.priority}`} />
          {task.assignee_display_name && (
            <div className="avatar sm" style={{ background: task.assignee_avatar_color || "var(--u-1)" }}>
              {getInitials(task.assignee_display_name)}
            </div>
          )}
        </div>
        {task.due_date && (
          <span className={`due ${overdue ? "overdue" : ""}`}>{formatDue(task.due_date)}</span>
        )}
      </div>
    </>
  );
}

function SortableCard({ task, onClick }: { task: Task; onClick: () => void }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id, data: { status: task.status } });

  return (
    <div
      ref={setNodeRef}
      className="k-card"
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
        cursor: "pointer",
      }}
      {...attributes}
      {...listeners}
      onClick={onClick}
    >
      <TaskCardContent task={task} />
    </div>
  );
}

function InlineTaskInput({
  onSubmit,
  onCancel,
}: {
  onSubmit: (title: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState("");
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => { ref.current?.focus(); }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && value.trim()) {
      onSubmit(value.trim());
    } else if (e.key === "Escape") {
      onCancel();
    }
  };

  return (
    <div className="k-card" style={{ padding: "8px 10px" }}>
      <input
        ref={ref}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={() => { if (value.trim()) onSubmit(value.trim()); else onCancel(); }}
        placeholder="Task title..."
        style={{
          width: "100%",
          background: "transparent",
          border: "none",
          outline: "none",
          color: "var(--text-primary)",
          fontSize: 13,
          fontFamily: "inherit",
        }}
      />
    </div>
  );
}

const DEFAULT_COLUMN_IDS = new Set(DEFAULT_COLUMNS.map((c) => c.id));

function DroppableColumn({
  col,
  tasks,
  onAddTask,
  onClickTask,
  onDeleteColumn,
}: {
  col: Column;
  tasks: Task[];
  onAddTask: (status: string, title: string) => void;
  onClickTask: (task: Task) => void;
  onDeleteColumn?: (id: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const taskIds = tasks.map((t) => t.id);
  const { setNodeRef, isOver } = useDroppable({ id: col.id });
  const isCustom = !DEFAULT_COLUMN_IDS.has(col.id);

  return (
    <div
      ref={setNodeRef}
      className="k-col"
      style={isOver ? { outline: "2px solid var(--accent)", outlineOffset: -2, borderRadius: "var(--r-lg)" } : undefined}
    >
      <div className="k-col-head">
        <span className="swatch" style={{ background: col.color }} />
        <span className="label">{col.label}</span>
        <span className="count">{tasks.length}</span>
        {isCustom && onDeleteColumn && (
          <button
            className="add"
            onClick={() => onDeleteColumn(col.id)}
            title="Delete column"
            style={{ color: "var(--text-tertiary)" }}
          >
            <Trash2 size={13} />
          </button>
        )}
        <button className="add" onClick={() => setAdding(true)}>
          <Plus size={14} />
        </button>
      </div>
      <SortableContext items={taskIds} strategy={verticalListSortingStrategy}>
        <div className="k-cards" data-column={col.id} style={{ minHeight: 40 }}>
          {tasks.map((task) => (
            <SortableCard key={task.id} task={task} onClick={() => onClickTask(task)} />
          ))}
          {adding && (
            <InlineTaskInput
              onSubmit={(title) => { setAdding(false); onAddTask(col.id, title); }}
              onCancel={() => setAdding(false)}
            />
          )}
        </div>
      </SortableContext>
      <button className="k-add-task" onClick={() => setAdding(true)}>
        <Plus size={14} />
        <span>Add task</span>
      </button>
    </div>
  );
}

function TaskDetailPanel({
  task,
  workspaceId,
  columns,
  onClose,
  onUpdate,
  onDelete,
}: {
  task: Task;
  workspaceId: string;
  columns: Column[];
  onClose: () => void;
  onUpdate: (updated: Partial<Task>) => void;
  onDelete: () => void;
}) {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description || "");
  const [status, setStatus] = useState(task.status);
  const [priority, setPriority] = useState(task.priority);
  const [dueDate, setDueDate] = useState(task.due_date?.split("T")[0] || "");
  const [labelInput, setLabelInput] = useState("");
  const [labels, setLabels] = useState<string[]>(task.labels || []);
  const [assignee, setAssignee] = useState(task.assignee_user_id || "");
  const [deleting, setDeleting] = useState(false);
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [commentText, setCommentText] = useState("");
  const [sendingComment, setSendingComment] = useState(false);
  const [calSyncing, setCalSyncing] = useState(false);
  const [calSynced, setCalSynced] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const commentsEndRef = useRef<HTMLDivElement>(null);
  const members = useWorkspaceStore((s) => s.members);

  useEffect(() => {
    api
      .get<TaskComment[]>(
        `/api/v1/workspaces/${workspaceId}/tasks/${task.id}/comments`,
      )
      .then(setComments)
      .catch(() => {});
  }, [workspaceId, task.id]);

  useEffect(() => {
    commentsEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [comments.length]);

  const save = useCallback(
    (updates: Record<string, unknown>) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        api.put(`/api/v1/workspaces/${workspaceId}/tasks/${task.id}`, updates).catch(() => {});
        onUpdate(updates as Partial<Task>);
      }, 600);
    },
    [workspaceId, task.id, onUpdate],
  );

  const syncToCalendar = async () => {
    setCalSyncing(true);
    try {
      await api.post(`/api/v1/workspaces/${workspaceId}/google-calendar/sync-task`, { task_id: task.id });
      setCalSynced(true);
      setTimeout(() => setCalSynced(false), 3000);
    } catch {
    } finally {
      setCalSyncing(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await api.delete(`/api/v1/workspaces/${workspaceId}/tasks/${task.id}`);
      onDelete();
    } catch {
      setDeleting(false);
    }
  };

  const addLabel = () => {
    if (labelInput.trim() && !labels.includes(labelInput.trim())) {
      const newLabels = [...labels, labelInput.trim()];
      setLabels(newLabels);
      setLabelInput("");
      save({ labels: newLabels });
    }
  };

  const removeLabel = (l: string) => {
    const newLabels = labels.filter((x) => x !== l);
    setLabels(newLabels);
    save({ labels: newLabels });
  };

  const sendComment = async () => {
    if (!commentText.trim()) return;
    setSendingComment(true);
    try {
      const c = await api.post<TaskComment>(
        `/api/v1/workspaces/${workspaceId}/tasks/${task.id}/comments`,
        { content: commentText.trim() },
      );
      setComments((prev) => [...prev, c]);
      setCommentText("");
    } catch {
      toast.error("Failed to post comment");
    } finally {
      setSendingComment(false);
    }
  };

  const getMemberName = (userId: string) => {
    const m = members.find((x) => x.user_id === userId);
    return m?.display_name || "Unknown";
  };

  const getMemberColor = (userId: string) => {
    const m = members.find((x) => x.user_id === userId);
    return m?.avatar_color || "var(--accent)";
  };

  return (
    <>
      <div
        style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", zIndex: 80 }}
        onClick={onClose}
      />
      <div
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          width: "min(480px, 90vw)",
          background: "var(--bg-surface)",
          borderLeft: "1px solid var(--border-subtle)",
          zIndex: 81,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between"
          style={{ padding: "14px 20px", borderBottom: "1px solid var(--border-subtle)" }}
        >
          <span style={{ fontSize: 13, color: "var(--text-secondary)", fontWeight: 500 }}>
            Task details
          </span>
          <div className="flex items-center gap-1">
            <button
              className="tb-btn icon"
              style={{ color: "var(--destructive)" }}
              title="Delete task"
              onClick={handleDelete}
              disabled={deleting}
            >
              <Trash2 size={14} />
            </button>
            <button className="tb-btn icon" onClick={onClose} title="Close">
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: "auto", padding: "20px" }}>
          {/* Title */}
          <textarea
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              save({ title: e.target.value });
            }}
            className="font-heading"
            style={{
              width: "100%",
              background: "transparent",
              border: "none",
              outline: "none",
              color: "var(--text-primary)",
              fontSize: 18,
              fontWeight: 600,
              resize: "none",
              fontFamily: "inherit",
              letterSpacing: "-0.01em",
              marginBottom: 16,
            }}
            rows={1}
            onInput={(e) => {
              const t = e.target as HTMLTextAreaElement;
              t.style.height = "auto";
              t.style.height = t.scrollHeight + "px";
            }}
          />

          {/* Properties grid */}
          <div className="flex flex-col gap-3" style={{ marginBottom: 20 }}>
            {/* Status */}
            <div className="flex items-center gap-3">
              <span style={{ width: 90, fontSize: "12.5px", color: "var(--text-secondary)", flexShrink: 0 }}>
                Status
              </span>
              <div className="flex gap-1 flex-wrap">
                {columns.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      setStatus(c.id);
                      save({ status: c.id });
                    }}
                    className="rounded px-2 py-0.5 text-xs font-medium transition-colors"
                    style={{
                      background: status === c.id ? `${c.color}30` : "var(--bg-overlay)",
                      color: status === c.id ? c.color : "var(--text-secondary)",
                      border: `1px solid ${status === c.id ? c.color : "var(--border-subtle)"}`,
                    }}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Priority */}
            <div className="flex items-center gap-3">
              <span style={{ width: 90, fontSize: "12.5px", color: "var(--text-secondary)", flexShrink: 0 }}>
                <Flag size={12} style={{ display: "inline", marginRight: 4, verticalAlign: "middle" }} />
                Priority
              </span>
              <div className="flex gap-1 flex-wrap">
                {priorities.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      setPriority(p.id as Task["priority"]);
                      save({ priority: p.id });
                    }}
                    className="rounded px-2 py-0.5 text-xs font-medium transition-colors"
                    style={{
                      background: priority === p.id ? `${p.color}25` : "var(--bg-overlay)",
                      color: priority === p.id ? p.color : "var(--text-secondary)",
                      border: `1px solid ${priority === p.id ? p.color : "var(--border-subtle)"}`,
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Assignee */}
            <div className="flex items-center gap-3">
              <span style={{ width: 90, fontSize: "12.5px", color: "var(--text-secondary)", flexShrink: 0 }}>
                <User size={12} style={{ display: "inline", marginRight: 4, verticalAlign: "middle" }} />
                Assignee
              </span>
              <select
                value={assignee}
                onChange={(e) => {
                  setAssignee(e.target.value);
                  save({ assignee_user_id: e.target.value || null });
                }}
                style={{
                  background: "var(--bg-overlay)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "var(--r-sm)",
                  padding: "4px 8px",
                  fontSize: "12.5px",
                  color: "var(--text-primary)",
                  fontFamily: "inherit",
                  outline: "none",
                  minWidth: 140,
                }}
              >
                <option value="">Unassigned</option>
                {members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.display_name}
                  </option>
                ))}
              </select>
            </div>

            {/* Due date */}
            <div className="flex items-center gap-3">
              <span style={{ width: 90, fontSize: "12.5px", color: "var(--text-secondary)", flexShrink: 0 }}>
                <Calendar size={12} style={{ display: "inline", marginRight: 4, verticalAlign: "middle" }} />
                Due date
              </span>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => {
                  setDueDate(e.target.value);
                  save({ due_date: e.target.value || null });
                }}
                style={{
                  background: "var(--bg-overlay)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "var(--r-sm)",
                  padding: "4px 8px",
                  fontSize: "12.5px",
                  color: "var(--text-primary)",
                  fontFamily: "inherit",
                  outline: "none",
                  colorScheme: "dark",
                }}
              />
              {dueDate && (
                <button
                  className="tb-btn icon"
                  style={{ color: "var(--text-tertiary)" }}
                  onClick={() => { setDueDate(""); save({ due_date: null }); }}
                  title="Clear date"
                >
                  <X size={12} />
                </button>
              )}
              {dueDate && (
                <button
                  className="tb-btn"
                  onClick={syncToCalendar}
                  disabled={calSyncing}
                  style={{
                    fontSize: "11px", padding: "2px 8px", gap: 4,
                    color: calSynced ? "hsl(142 50% 55%)" : "var(--text-secondary)",
                  }}
                  title="Sync due date to Google Calendar"
                >
                  <Calendar size={10} /> {calSyncing ? "..." : calSynced ? "Synced!" : "Sync"}
                </button>
              )}
            </div>

            {/* Labels */}
            <div className="flex items-start gap-3">
              <span style={{ width: 90, fontSize: "12.5px", color: "var(--text-secondary)", flexShrink: 0, paddingTop: 4 }}>
                <Tag size={12} style={{ display: "inline", marginRight: 4, verticalAlign: "middle" }} />
                Labels
              </span>
              <div style={{ flex: 1 }}>
                <div className="flex flex-wrap gap-1 mb-1.5">
                  {labels.map((l) => (
                    <span
                      key={l}
                      className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium"
                      style={{ background: "var(--accent-dim)", color: "var(--accent)" }}
                    >
                      {l}
                      <button
                        onClick={() => removeLabel(l)}
                        style={{ color: "var(--accent)", cursor: "pointer", lineHeight: 1 }}
                      >
                        <X size={10} />
                      </button>
                    </span>
                  ))}
                </div>
                <input
                  value={labelInput}
                  onChange={(e) => setLabelInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLabel(); } }}
                  placeholder="Add label..."
                  style={{
                    background: "transparent",
                    border: "none",
                    outline: "none",
                    color: "var(--text-primary)",
                    fontSize: "12.5px",
                    fontFamily: "inherit",
                    width: "100%",
                  }}
                />
              </div>
            </div>
          </div>

          {/* Description */}
          <div style={{ marginBottom: 16 }}>
            <span style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
              Description
            </span>
            <textarea
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                save({ description: e.target.value || null });
              }}
              placeholder="Add a description..."
              rows={4}
              style={{
                width: "100%",
                background: "var(--bg-overlay)",
                border: "1px solid var(--border-subtle)",
                borderRadius: "var(--r-md)",
                padding: "10px 12px",
                fontSize: 13,
                color: "var(--text-primary)",
                fontFamily: "inherit",
                resize: "vertical",
                outline: "none",
                lineHeight: 1.5,
              }}
            />
          </div>

          {/* Activity / Comments */}
          <div style={{ marginTop: 8, marginBottom: 16 }}>
            <span
              style={{
                fontSize: "12.5px",
                fontWeight: 600,
                color: "var(--text-secondary)",
                display: "block",
                marginBottom: 10,
                textTransform: "uppercase",
                letterSpacing: "0.04em",
              }}
            >
              Activity
            </span>

            <div className="flex flex-col gap-3">
              {/* Created event */}
              <div className="flex items-start gap-2.5">
                <div
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: "50%",
                    background: "var(--bg-overlay)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                    marginTop: 1,
                  }}
                >
                  <Plus size={12} style={{ color: "var(--text-secondary)" }} />
                </div>
                <div>
                  <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                    Task created
                  </div>
                  <div style={{ fontSize: "11.5px", color: "var(--text-tertiary)" }}>
                    {new Date(task.created_at).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </div>
                </div>
              </div>

              {/* Comments */}
              {comments.map((c) => (
                <div key={c.id} className="flex items-start gap-2.5">
                  <div
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: "50%",
                      background: getMemberColor(c.user_id),
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                      fontSize: 11,
                      fontWeight: 600,
                      color: "rgba(0,0,0,0.7)",
                      marginTop: 1,
                    }}
                  >
                    {getInitials(getMemberName(c.user_id))}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ fontSize: 13, fontWeight: 500 }}>
                      {getMemberName(c.user_id)}
                    </span>
                    <div
                      style={{
                        fontSize: 13,
                        color: "var(--text-primary)",
                        background: "var(--bg-overlay)",
                        border: "1px solid var(--border-subtle)",
                        borderRadius: "var(--r-md)",
                        padding: "8px 10px",
                        marginTop: 4,
                        lineHeight: 1.5,
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      {c.content}
                    </div>
                    <div style={{ fontSize: "11.5px", color: "var(--text-tertiary)", marginTop: 3 }}>
                      {new Date(c.created_at).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </div>
                  </div>
                </div>
              ))}
              <div ref={commentsEndRef} />
            </div>
          </div>
        </div>

        {/* Comment input — pinned to bottom */}
        <div
          style={{
            borderTop: "1px solid var(--border-subtle)",
            padding: "12px 20px",
            display: "flex",
            gap: 8,
            alignItems: "flex-end",
          }}
        >
          <textarea
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendComment();
              }
            }}
            placeholder="Add a comment..."
            rows={1}
            style={{
              flex: 1,
              background: "var(--bg-overlay)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--r-md)",
              padding: "8px 10px",
              fontSize: 13,
              color: "var(--text-primary)",
              fontFamily: "inherit",
              resize: "none",
              outline: "none",
              lineHeight: 1.4,
            }}
          />
          <button
            onClick={sendComment}
            disabled={!commentText.trim() || sendingComment}
            style={{
              width: 32,
              height: 32,
              borderRadius: "var(--r-md)",
              background: commentText.trim()
                ? "var(--accent)"
                : "var(--bg-overlay)",
              border: "none",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: commentText.trim() ? "pointer" : "not-allowed",
              flexShrink: 0,
            }}
          >
            <Send
              size={14}
              style={{
                color: commentText.trim()
                  ? "white"
                  : "var(--text-tertiary)",
              }}
            />
          </button>
        </div>
      </div>
    </>
  );
}

export default function TasksPage() {
  const params = useParams();
  const workspaceId = params.workspaceId as string;
  const undoPush = useUndoStore((s) => s.push);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [columns, setColumns] = useState<Column[]>(DEFAULT_COLUMNS);
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [addingColumn, setAddingColumn] = useState(false);
  const [newColName, setNewColName] = useState("");
  const newColRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.get<Task[]>(`/api/v1/workspaces/${workspaceId}/tasks`).then((data) => {
      setTasks(data || []);
    });
  }, [workspaceId]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );

  const addTask = useCallback(
    (status: string, title: string) => {
      api
        .post<Task>(`/api/v1/workspaces/${workspaceId}/tasks`, {
          title,
          status,
          priority: "medium",
        })
        .then((task) => {
          setTasks((prev) => [...prev, { ...task, labels: task.labels || [] }]);
          undoPush({
            label: `Created task "${title}"`,
            localUndo: () => {
              api.delete(`/api/v1/workspaces/${workspaceId}/tasks/${task.id}`).catch(() => {});
              setTasks((prev) => prev.filter((t) => t.id !== task.id));
            },
          });
        });
    },
    [workspaceId],
  );

  const addColumn = useCallback(() => {
    const name = newColName.trim();
    if (!name) return;
    const id = name.toLowerCase().replace(/\s+/g, "_").replace(/[^a-z0-9_]/g, "");
    if (columns.some((c) => c.id === id)) {
      toast.error("A column with that name already exists");
      return;
    }
    const color = COLUMN_COLORS[columns.length % COLUMN_COLORS.length];
    setColumns((prev) => [...prev, { id, label: name, color }]);
    setNewColName("");
    setAddingColumn(false);
    toast.success(`Column "${name}" added`);
  }, [newColName, columns]);

  const deleteColumn = useCallback(
    (colId: string) => {
      const colTasks = tasks.filter((t) => t.status === colId);
      if (colTasks.length > 0) {
        setTasks((prev) =>
          prev.map((t) => (t.status === colId ? { ...t, status: "todo" } : t)),
        );
        colTasks.forEach((t) => {
          api.put(`/api/v1/workspaces/${workspaceId}/tasks/${t.id}`, { status: "todo" }).catch(() => {});
        });
      }
      setColumns((prev) => prev.filter((c) => c.id !== colId));
      toast.success("Column removed");
    },
    [tasks, workspaceId],
  );

  const getColumnId = useCallback(
    (id: string): string | undefined => {
      if (columns.some((c) => c.id === id)) return id;
      const task = tasks.find((t) => t.id === id);
      return task?.status;
    },
    [tasks, columns],
  );

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      setActiveTask(tasks.find((t) => t.id === event.active.id) || null);
    },
    [tasks],
  );

  const handleDragOver = useCallback(
    (event: DragOverEvent) => {
      const { active, over } = event;
      if (!over) return;

      const activeColId = getColumnId(active.id as string);
      const overColId = getColumnId(over.id as string);
      if (!activeColId || !overColId) return;
      if (activeColId === overColId) return;

      setTasks((prev) =>
        prev.map((t) => (t.id === active.id ? { ...t, status: overColId } : t)),
      );
    },
    [getColumnId],
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      setActiveTask(null);
      if (!over) return;

      const activeId = active.id as string;
      const overId = over.id as string;

      const activeColId = getColumnId(activeId);
      if (!activeColId) return;

      const colTasks = tasks.filter((t) => t.status === activeColId);
      const oldIndex = colTasks.findIndex((t) => t.id === activeId);
      const newIndex = colTasks.findIndex((t) => t.id === overId);

      if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
        const reordered = arrayMove(colTasks, oldIndex, newIndex);
        setTasks((prev) => {
          const others = prev.filter((t) => t.status !== activeColId);
          return [...others, ...reordered];
        });
      }

      const task = tasks.find((t) => t.id === activeId);
      if (task) {
        api.put(`/api/v1/workspaces/${workspaceId}/tasks/${task.id}`, {
          status: task.status,
        }).catch(() => {});
      }
    },
    [tasks, workspaceId, getColumnId],
  );

  const handleTaskUpdate = useCallback(
    (updates: Partial<Task>) => {
      if (!selectedTask) return;
      setTasks((prev) =>
        prev.map((t) => (t.id === selectedTask.id ? { ...t, ...updates } : t)),
      );
      setSelectedTask((prev) => (prev ? { ...prev, ...updates } : prev));
    },
    [selectedTask],
  );

  const handleTaskDelete = useCallback(() => {
    if (!selectedTask) return;
    const deleted = selectedTask;
    setTasks((prev) => prev.filter((t) => t.id !== deleted.id));
    setSelectedTask(null);
    undoPush({
      label: `Deleted task "${deleted.title}"`,
      localUndo: () => {
        setTasks((prev) => [...prev, deleted]);
      },
    });
  }, [selectedTask, undoPush]);

  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
      >
        <div className="kanban">
          {columns.map((col) => (
            <DroppableColumn
              key={col.id}
              col={col}
              tasks={tasks.filter((t) => t.status === col.id)}
              onAddTask={addTask}
              onClickTask={setSelectedTask}
              onDeleteColumn={deleteColumn}
            />
          ))}
          {/* Add column */}
          <div style={{ minWidth: 260, flexShrink: 0, paddingTop: 2 }}>
            {addingColumn ? (
              <div
                style={{
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "var(--r-lg)",
                  padding: 12,
                }}
              >
                <input
                  ref={newColRef}
                  value={newColName}
                  onChange={(e) => setNewColName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") addColumn();
                    if (e.key === "Escape") { setAddingColumn(false); setNewColName(""); }
                  }}
                  placeholder="Column name..."
                  autoFocus
                  style={{
                    width: "100%",
                    background: "var(--bg-overlay)",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: "var(--r-sm)",
                    padding: "6px 10px",
                    fontSize: 13,
                    color: "var(--text-primary)",
                    fontFamily: "inherit",
                    outline: "none",
                    marginBottom: 8,
                  }}
                />
                <div className="flex gap-2">
                  <button
                    className="tb-btn primary"
                    style={{ fontSize: 12, padding: "4px 12px" }}
                    onClick={addColumn}
                  >
                    Add
                  </button>
                  <button
                    className="tb-btn"
                    style={{ fontSize: 12, padding: "4px 12px" }}
                    onClick={() => { setAddingColumn(false); setNewColName(""); }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setAddingColumn(true)}
                className="flex items-center gap-1.5 rounded-[var(--r-lg)] w-full justify-center"
                style={{
                  padding: "10px 16px",
                  background: "var(--bg-surface)",
                  border: "1px dashed var(--border-subtle)",
                  color: "var(--text-secondary)",
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: "pointer",
                  transition: "border-color 0.15s, color 0.15s",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = "var(--accent)";
                  e.currentTarget.style.color = "var(--accent)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = "var(--border-subtle)";
                  e.currentTarget.style.color = "var(--text-secondary)";
                }}
              >
                <Plus size={14} />
                Add column
              </button>
            )}
          </div>
        </div>
        <DragOverlay>
          {activeTask ? (
            <div className="k-card" style={{ boxShadow: "var(--shadow-lg)", cursor: "grabbing" }}>
              <TaskCardContent task={activeTask} />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {selectedTask && (
        <TaskDetailPanel
          task={selectedTask}
          workspaceId={workspaceId}
          columns={columns}
          onClose={() => setSelectedTask(null)}
          onUpdate={handleTaskUpdate}
          onDelete={handleTaskDelete}
        />
      )}
    </>
  );
}
