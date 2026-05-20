"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter, useParams } from "next/navigation";
import {
  FileText,
  CheckSquare,
  Users,
  Scale,
  Workflow,
  Activity,
  ArrowRight,
  Clock,
  TrendingUp,
  Zap,
  StickyNote,
  Plus,
  BarChart3,
} from "lucide-react";
import { useAuthStore } from "@/stores/auth";
import { useWorkspaceStore } from "@/stores/workspace";
import { api } from "@/lib/api";
import { formatRelativeTime } from "@/lib/utils";

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function formatDate(): string {
  return new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

interface TaskSummary {
  id: string;
  title: string;
  status: string;
  priority: string;
  due_date: string | null;
}

interface DecisionSummary {
  id: string;
  title: string;
  status: string;
  decided_at: string;
}

interface WorkflowSummary {
  id: string;
  title: string;
  trigger_type: string;
  is_active: boolean;
  updated_at: string;
}

interface ActivityEvent {
  id: string;
  event_type: string;
  entity_type: string;
  entity_label: string | null;
  created_at: string;
}

const statusLabels: Record<string, string> = {
  todo: "To Do",
  in_progress: "In Progress",
  in_review: "In Review",
  done: "Done",
  cancelled: "Cancelled",
};

const statusColors: Record<string, string> = {
  todo: "var(--text-secondary)",
  in_progress: "hsl(38 85% 55%)",
  in_review: "var(--accent)",
  done: "hsl(142 50% 55%)",
  cancelled: "var(--text-disabled, hsl(0 0% 45%))",
};

const priorityColors: Record<string, string> = {
  critical: "var(--destructive)",
  high: "hsl(20 85% 60%)",
  medium: "hsl(38 85% 55%)",
  low: "hsl(210 50% 60%)",
  none: "var(--text-tertiary)",
};

export default function HomePage() {
  const router = useRouter();
  const params = useParams();
  const workspaceId = params.workspaceId as string;
  const user = useAuthStore((s) => s.user);
  const { pageTree, members } = useWorkspaceStore();
  const displayName = user?.display_name?.split(" ")[0] || "there";

  const [allTasks, setAllTasks] = useState<TaskSummary[]>([]);
  const [decisions, setDecisions] = useState<DecisionSummary[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowSummary[]>([]);
  const [activity, setActivity] = useState<ActivityEvent[]>([]);

  useEffect(() => {
    api.get<TaskSummary[]>(`/api/v1/workspaces/${workspaceId}/tasks`)
      .then((data) => setAllTasks(data || []))
      .catch(() => {});
    api.get<DecisionSummary[]>(`/api/v1/workspaces/${workspaceId}/decisions`)
      .then((data) => setDecisions((data || []).slice(0, 4)))
      .catch(() => {});
    api.get<WorkflowSummary[]>(`/api/v1/workspaces/${workspaceId}/workflows`)
      .then((data) => setWorkflows(data || []))
      .catch(() => {});
    api.get<{ data: ActivityEvent[] }>(`/api/v1/workspaces/${workspaceId}/activity?per_page=8`)
      .then((res) => setActivity(res.data || []))
      .catch(() => {});
  }, [workspaceId]);

  const flatPages = pageTree.flatMap(function flatten(p): typeof pageTree {
    return [p, ...p.children.flatMap(flatten)];
  });
  const recentPages = flatPages.slice(0, 4);
  const myTasks = allTasks.filter((t) => t.status === "todo" || t.status === "in_progress").slice(0, 5);

  // Task stats
  const tasksByStatus: Record<string, number> = {};
  for (const t of allTasks) {
    tasksByStatus[t.status] = (tasksByStatus[t.status] || 0) + 1;
  }
  const totalTasks = allTasks.length;
  const completedTasks = tasksByStatus["done"] || 0;
  const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const activeWorkflows = workflows.filter((w) => w.is_active).length;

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
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  return (
    <div style={{ maxWidth: 1000, margin: "0 auto", padding: "40px 32px 80px" }}>
      {/* Greeting */}
      <div style={{ marginBottom: 32 }}>
        <h1
          className="font-heading"
          style={{ fontSize: 30, fontWeight: 600, letterSpacing: "-0.025em", margin: 0 }}
        >
          {getGreeting()}, {displayName}.
        </h1>
        <p style={{ color: "var(--text-secondary)", fontSize: 14, marginTop: 4 }}>
          {formatDate()}
        </p>
      </div>

      {/* Quick actions */}
      <div className="flex gap-2" style={{ marginBottom: 28 }}>
        {[
          { icon: FileText, label: "New page", path: `/${workspaceId}/pages/new` },
          { icon: CheckSquare, label: "View tasks", path: `/${workspaceId}/tasks` },
          { icon: Scale, label: "Decisions", path: `/${workspaceId}/decisions` },
          { icon: Workflow, label: "Workflows", path: `/${workspaceId}/workflows` },
        ].map((a) => (
          <button
            key={a.label}
            className="flex items-center gap-2 rounded-[var(--r-md)] px-3.5 py-2"
            style={{
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              fontSize: 13,
              fontWeight: 500,
              color: "var(--text-primary)",
              cursor: "pointer",
              transition: "all 0.12s",
            }}
            onClick={() => router.push(a.path)}
            onMouseEnter={(e) => { e.currentTarget.style.borderColor = "var(--border-interactive)"; e.currentTarget.style.background = "var(--bg-overlay)"; }}
            onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--border-subtle)"; e.currentTarget.style.background = "var(--bg-surface)"; }}
          >
            <a.icon size={14} style={{ color: "var(--accent)" }} />
            {a.label}
          </button>
        ))}
      </div>

      {/* Stats row */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 28 }}>
        <div
          className="rounded-[var(--r-lg)]"
          style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", padding: 18 }}
        >
          <div className="flex items-center gap-2" style={{ marginBottom: 12 }}>
            <FileText size={14} style={{ color: "hsl(250 80% 65%)" }} />
            <span style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Pages
            </span>
          </div>
          <div className="font-heading" style={{ fontSize: 28, fontWeight: 600, letterSpacing: "-0.02em", lineHeight: 1 }}>
            {flatPages.length}
          </div>
        </div>

        <div
          className="rounded-[var(--r-lg)]"
          style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", padding: 18 }}
        >
          <div className="flex items-center gap-2" style={{ marginBottom: 12 }}>
            <CheckSquare size={14} style={{ color: "hsl(38 85% 55%)" }} />
            <span style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Tasks
            </span>
          </div>
          <div className="flex items-end gap-2">
            <div className="font-heading" style={{ fontSize: 28, fontWeight: 600, letterSpacing: "-0.02em", lineHeight: 1 }}>
              {totalTasks}
            </div>
            <span style={{ fontSize: 12, color: "hsl(142 50% 55%)", marginBottom: 2 }}>
              {completionRate}% done
            </span>
          </div>
        </div>

        <div
          className="rounded-[var(--r-lg)]"
          style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", padding: 18 }}
        >
          <div className="flex items-center gap-2" style={{ marginBottom: 12 }}>
            <Users size={14} style={{ color: "hsl(310 50% 65%)" }} />
            <span style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Members
            </span>
          </div>
          <div className="font-heading" style={{ fontSize: 28, fontWeight: 600, letterSpacing: "-0.02em", lineHeight: 1 }}>
            {members.length}
          </div>
        </div>

        <div
          className="rounded-[var(--r-lg)]"
          style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", padding: 18 }}
        >
          <div className="flex items-center gap-2" style={{ marginBottom: 12 }}>
            <Workflow size={14} style={{ color: "hsl(142 50% 55%)" }} />
            <span style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Workflows
            </span>
          </div>
          <div className="flex items-end gap-2">
            <div className="font-heading" style={{ fontSize: 28, fontWeight: 600, letterSpacing: "-0.02em", lineHeight: 1 }}>
              {workflows.length}
            </div>
            <span style={{ fontSize: 12, color: "var(--accent)", marginBottom: 2 }}>
              {activeWorkflows} active
            </span>
          </div>
        </div>
      </div>

      {/* Two-column layout */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 28 }}>
        {/* Task breakdown */}
        <div
          className="rounded-[var(--r-lg)]"
          style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", padding: 20 }}
        >
          <div className="flex items-center justify-between" style={{ marginBottom: 16 }}>
            <div className="flex items-center gap-2">
              <BarChart3 size={14} style={{ color: "var(--accent)" }} />
              <span style={{ fontSize: 13, fontWeight: 600 }}>Task Breakdown</span>
            </div>
            <button
              style={{ fontSize: 12, color: "var(--accent)", background: "none", border: "none", cursor: "pointer", fontWeight: 500 }}
              onClick={() => router.push(`/${workspaceId}/tasks`)}
            >
              View board <ArrowRight size={11} style={{ display: "inline", verticalAlign: "middle" }} />
            </button>
          </div>
          {totalTasks === 0 ? (
            <p style={{ fontSize: 13, color: "var(--text-tertiary)", padding: "16px 0", textAlign: "center" }}>
              No tasks yet
            </p>
          ) : (
            <>
              {/* Bar chart */}
              <div className="flex gap-1" style={{ height: 8, borderRadius: 4, overflow: "hidden", marginBottom: 14 }}>
                {["todo", "in_progress", "in_review", "done", "cancelled"].map((s) => {
                  const count = tasksByStatus[s] || 0;
                  if (count === 0) return null;
                  return (
                    <div
                      key={s}
                      style={{
                        flex: count,
                        background: statusColors[s],
                        borderRadius: 2,
                        minWidth: count > 0 ? 4 : 0,
                      }}
                    />
                  );
                })}
              </div>
              <div className="flex flex-col gap-1.5">
                {["todo", "in_progress", "in_review", "done", "cancelled"].map((s) => {
                  const count = tasksByStatus[s] || 0;
                  if (count === 0) return null;
                  return (
                    <div key={s} className="flex items-center gap-2" style={{ fontSize: 12.5 }}>
                      <span style={{ width: 8, height: 8, borderRadius: "50%", background: statusColors[s], flexShrink: 0 }} />
                      <span style={{ flex: 1, color: "var(--text-secondary)" }}>{statusLabels[s] || s}</span>
                      <span style={{ fontWeight: 600 }}>{count}</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Recent activity */}
        <div
          className="rounded-[var(--r-lg)]"
          style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", padding: 20 }}
        >
          <div className="flex items-center justify-between" style={{ marginBottom: 16 }}>
            <div className="flex items-center gap-2">
              <Activity size={14} style={{ color: "var(--accent)" }} />
              <span style={{ fontSize: 13, fontWeight: 600 }}>Recent Activity</span>
            </div>
            <button
              style={{ fontSize: 12, color: "var(--accent)", background: "none", border: "none", cursor: "pointer", fontWeight: 500 }}
              onClick={() => router.push(`/${workspaceId}/health`)}
            >
              Health <ArrowRight size={11} style={{ display: "inline", verticalAlign: "middle" }} />
            </button>
          </div>
          {activity.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--text-tertiary)", padding: "16px 0", textAlign: "center" }}>
              No recent activity
            </p>
          ) : (
            <div className="flex flex-col gap-1">
              {activity.slice(0, 6).map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-center gap-2 rounded px-2 py-1.5"
                  style={{ fontSize: 12.5 }}
                >
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      background: ev.event_type === "create" ? "hsl(142 50% 55%)" : ev.event_type === "delete" ? "hsl(0 65% 60%)" : "var(--accent)",
                      flexShrink: 0,
                    }}
                  />
                  <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    <span style={{ textTransform: "capitalize" }}>{ev.event_type}</span>{" "}
                    <span style={{ color: "var(--text-secondary)" }}>{ev.entity_type}</span>{" "}
                    {ev.entity_label && <span style={{ fontWeight: 500 }}>{ev.entity_label}</span>}
                  </span>
                  <span style={{ fontSize: 11, color: "var(--text-tertiary)", flexShrink: 0 }}>
                    {formatRelativeTime(ev.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* My Tasks + Recent Pages side by side */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 28 }}>
        {/* My Tasks */}
        <div
          className="rounded-[var(--r-lg)]"
          style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", padding: 20 }}
        >
          <div className="flex items-center justify-between" style={{ marginBottom: 14 }}>
            <div className="flex items-center gap-2">
              <CheckSquare size={14} style={{ color: "hsl(38 85% 55%)" }} />
              <span style={{ fontSize: 13, fontWeight: 600 }}>My Tasks</span>
            </div>
            <button
              style={{ fontSize: 12, color: "var(--accent)", background: "none", border: "none", cursor: "pointer", fontWeight: 500 }}
              onClick={() => router.push(`/${workspaceId}/tasks`)}
            >
              Board <ArrowRight size={11} style={{ display: "inline", verticalAlign: "middle" }} />
            </button>
          </div>
          {myTasks.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--text-tertiary)", padding: "16px 0", textAlign: "center" }}>
              No tasks assigned to you
            </p>
          ) : (
            <div className="flex flex-col">
              {myTasks.map((task) => (
                <div
                  key={task.id}
                  className="flex items-center gap-2.5 rounded px-2 py-2"
                  style={{ cursor: "pointer", fontSize: 13, transition: "background 0.1s" }}
                  onClick={() => router.push(`/${workspaceId}/tasks`)}
                  onMouseEnter={(e) => { e.currentTarget.style.background = "var(--bg-overlay)"; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                >
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: priorityColors[task.priority] || "var(--text-tertiary)", flexShrink: 0 }} />
                  <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {task.title}
                  </span>
                  {task.due_date && (
                    <span style={{ fontSize: 11.5, color: isDueOverdue(task.due_date) ? "var(--destructive)" : "var(--text-tertiary)", flexShrink: 0 }}>
                      {formatDue(task.due_date)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Pages */}
        <div
          className="rounded-[var(--r-lg)]"
          style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", padding: 20 }}
        >
          <div className="flex items-center justify-between" style={{ marginBottom: 14 }}>
            <div className="flex items-center gap-2">
              <FileText size={14} style={{ color: "hsl(250 80% 65%)" }} />
              <span style={{ fontSize: 13, fontWeight: 600 }}>Recent Pages</span>
            </div>
            <button
              style={{ fontSize: 12, color: "var(--accent)", background: "none", border: "none", cursor: "pointer", fontWeight: 500 }}
              onClick={() => router.push(`/${workspaceId}/pages`)}
            >
              All pages <ArrowRight size={11} style={{ display: "inline", verticalAlign: "middle" }} />
            </button>
          </div>
          {recentPages.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--text-tertiary)", padding: "16px 0", textAlign: "center" }}>
              No pages yet
            </p>
          ) : (
            <div className="flex flex-col">
              {recentPages.map((page) => (
                <div
                  key={page.id}
                  className="flex items-center gap-2.5 rounded px-2 py-2"
                  style={{ cursor: "pointer", fontSize: 13, transition: "background 0.1s" }}
                  onClick={() => router.push(`/${workspaceId}/pages/${page.id}`)}
                  onMouseEnter={(e) => { e.currentTarget.style.background = "var(--bg-overlay)"; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                >
                  <span style={{ fontSize: 16 }}>{page.icon_emoji || "📄"}</span>
                  <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {page.title || "Untitled"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Decisions row */}
      {decisions.length > 0 && (
        <div
          className="rounded-[var(--r-lg)]"
          style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", padding: 20 }}
        >
          <div className="flex items-center justify-between" style={{ marginBottom: 14 }}>
            <div className="flex items-center gap-2">
              <Scale size={14} style={{ color: "hsl(0 65% 60%)" }} />
              <span style={{ fontSize: 13, fontWeight: 600 }}>Recent Decisions</span>
            </div>
            <button
              style={{ fontSize: 12, color: "var(--accent)", background: "none", border: "none", cursor: "pointer", fontWeight: 500 }}
              onClick={() => router.push(`/${workspaceId}/decisions`)}
            >
              All decisions <ArrowRight size={11} style={{ display: "inline", verticalAlign: "middle" }} />
            </button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 10 }}>
            {decisions.map((d) => (
              <div
                key={d.id}
                className="rounded-[var(--r-md)]"
                style={{
                  padding: "12px 14px",
                  background: "var(--bg-overlay)",
                  cursor: "pointer",
                  transition: "border-color 0.12s",
                  border: "1px solid transparent",
                }}
                onClick={() => router.push(`/${workspaceId}/decisions`)}
                onMouseEnter={(e) => { e.currentTarget.style.borderColor = "var(--border-interactive)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.borderColor = "transparent"; }}
              >
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {d.title}
                </div>
                <div className="flex items-center gap-2" style={{ fontSize: 11.5, color: "var(--text-tertiary)" }}>
                  <span
                    className="rounded px-1 py-0.5 text-[10px] font-medium"
                    style={{
                      background: d.status === "active" ? "hsla(142 50% 55% / 0.15)" : "var(--bg-overlay)",
                      color: d.status === "active" ? "hsl(142 50% 65%)" : "var(--text-secondary)",
                      textTransform: "capitalize",
                    }}
                  >
                    {d.status}
                  </span>
                  <span>{formatRelativeTime(d.decided_at)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
