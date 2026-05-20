"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import {
  Activity,
  FileText,
  CheckSquare,
  AlertTriangle,
  Clock,
  TrendingUp,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatRelativeTime } from "@/lib/utils";

interface HealthDashboard {
  total_pages: number;
  total_tasks: number;
  stale_pages: number;
  overdue_tasks: number;
  computed_live?: boolean;
}

interface ActivityEvent {
  id: string;
  actor_user_id: string;
  event_type: string;
  entity_type: string;
  entity_id: string;
  entity_title: string | null;
  metadata: Record<string, unknown> | null;
  is_undone: boolean;
  created_at: string;
}

const RELEVANT_TYPES = new Set(["create", "update", "delete"]);

function StatCard({
  icon: Icon,
  label,
  value,
  color,
}: {
  icon: React.ComponentType<{ size?: number }>;
  label: string;
  value: number;
  color: string;
}) {
  return (
    <div
      className="rounded-[var(--r-lg)] p-5"
      style={{
        background: "var(--bg-surface)",
        border: "1px solid var(--border-subtle)",
      }}
    >
      <div className="flex items-center gap-3 mb-3">
        <div
          className="grid place-items-center rounded-lg"
          style={{ width: 36, height: 36, background: `${color}20`, color }}
        >
          <Icon size={18} />
        </div>
        <span style={{ fontSize: "12.5px", color: "var(--text-secondary)", fontWeight: 500 }}>
          {label}
        </span>
      </div>
      <div className="font-heading" style={{ fontSize: 28, fontWeight: 600, letterSpacing: "-0.02em" }}>
        {value}
      </div>
    </div>
  );
}

function eventLabel(eventType: string, entityType: string): string {
  const action = eventType === "create" ? "Created" : eventType === "update" ? "Updated" : eventType === "delete" ? "Deleted" : eventType.replace(/_/g, " ");
  const entity = entityType.charAt(0).toUpperCase() + entityType.slice(1);
  return `${action} ${entity}`;
}

function entityIcon(type: string) {
  if (type === "page") return FileText;
  if (type === "task") return CheckSquare;
  return Activity;
}

export default function HealthPage() {
  const params = useParams();
  const workspaceId = params.workspaceId as string;
  const [dashboard, setDashboard] = useState<HealthDashboard | null>(null);
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.get<HealthDashboard>(`/api/v1/workspaces/${workspaceId}/health-dashboard`),
      api.get<{ data: ActivityEvent[] }>(`/api/v1/workspaces/${workspaceId}/activity`),
    ])
      .then(([health, activity]) => {
        setDashboard(health);
        setEvents(activity.data || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [workspaceId]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: "36px 32px 80px" }}>
      <div className="flex items-center gap-3" style={{ marginBottom: 28 }}>
        <div
          className="grid place-items-center rounded-xl"
          style={{ width: 40, height: 40, background: "var(--accent-dim)", color: "var(--accent)" }}
        >
          <Activity size={20} />
        </div>
        <div>
          <h1 className="font-heading" style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em" }}>
            Workspace Health
          </h1>
          <p style={{ fontSize: "12.5px", color: "var(--text-secondary)" }}>
            Overview of workspace metrics and recent activity
          </p>
        </div>
      </div>

      {dashboard && (
        <div
          className="grid gap-4"
          style={{ gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", marginBottom: 36 }}
        >
          <StatCard icon={FileText} label="Total Pages" value={dashboard.total_pages} color="hsl(210 80% 60%)" />
          <StatCard icon={CheckSquare} label="Total Tasks" value={dashboard.total_tasks} color="hsl(142 50% 55%)" />
          <StatCard icon={Clock} label="Stale Pages" value={dashboard.stale_pages} color="hsl(40 80% 55%)" />
          <StatCard icon={AlertTriangle} label="Overdue Tasks" value={dashboard.overdue_tasks} color="hsl(0 65% 55%)" />
        </div>
      )}

      <div>
        <h2 className="font-heading" style={{ fontSize: 16, fontWeight: 600, marginBottom: 16 }}>
          Recent Activity
        </h2>
        {events.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16" style={{ color: "var(--text-secondary)" }}>
            <TrendingUp size={32} style={{ marginBottom: 8, opacity: 0.3 }} />
            <p style={{ fontSize: "13px" }}>No activity recorded yet.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            {events
              .filter((e) => RELEVANT_TYPES.has(e.event_type) && !e.is_undone)
              .slice(0, 30)
              .map((event) => {
                const Icon = entityIcon(event.entity_type);
                const color = event.event_type === "create" ? "hsl(142 50% 55%)"
                  : event.event_type === "delete" ? "hsl(0 65% 55%)"
                  : "hsl(210 60% 55%)";
                return (
                  <div
                    key={event.id}
                    className="flex items-center gap-3 rounded-[var(--r-md)] px-3 py-2.5"
                    style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)" }}
                  >
                    <div
                      className="grid place-items-center rounded"
                      style={{ width: 28, height: 28, background: `${color}18`, color, flexShrink: 0 }}
                    >
                      <Icon size={14} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ fontSize: 13, fontWeight: 500 }}>
                        {eventLabel(event.event_type, event.entity_type)}
                      </span>
                      {event.entity_title && (
                        <span style={{ fontSize: 13, color: "var(--text-secondary)", marginLeft: 6 }}>
                          &ldquo;{event.entity_title}&rdquo;
                        </span>
                      )}
                    </div>
                    <span style={{ fontSize: "11.5px", color: "var(--text-tertiary)", flexShrink: 0 }}>
                      {formatRelativeTime(event.created_at)}
                    </span>
                  </div>
                );
              })}
          </div>
        )}
      </div>
    </div>
  );
}
