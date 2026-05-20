"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { Inbox, CheckCheck } from "lucide-react";
import { api } from "@/lib/api";
import { formatRelativeTime } from "@/lib/utils";

interface Notification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  entity_type: string | null;
  entity_id: string | null;
  actor_display_name: string | null;
  actor_avatar_color: string | null;
  is_read: boolean;
  created_at: string;
}

export default function InboxPage() {
  const params = useParams();
  const workspaceId = params.workspaceId as string;
  const [notifications, setNotifications] = useState<Notification[]>([]);

  useEffect(() => {
    api
      .get<{ data: Notification[] }>(`/api/v1/workspaces/${workspaceId}/notifications`)
      .then((res) => setNotifications(res.data || []))
      .catch(() => {});
  }, [workspaceId]);

  const markRead = (id: string) => {
    api.post(`/api/v1/workspaces/${workspaceId}/notifications/${id}/read`).catch(() => {});
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)),
    );
  };

  const markAllRead = () => {
    api.post(`/api/v1/workspaces/${workspaceId}/notifications/read-all`).catch(() => {});
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <div style={{ maxWidth: 800, margin: "0 auto", padding: "36px 32px 80px" }}>
      <div className="flex items-center justify-between" style={{ marginBottom: 24 }}>
        <h1
          className="font-heading"
          style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em" }}
        >
          Inbox
          {unreadCount > 0 && (
            <span
              style={{
                fontSize: 13,
                fontWeight: 500,
                color: "var(--accent)",
                marginLeft: 8,
              }}
            >
              {unreadCount} new
            </span>
          )}
        </h1>
        {unreadCount > 0 && (
          <button
            className="tb-btn ghost-border"
            onClick={markAllRead}
            style={{ fontSize: "12.5px" }}
          >
            <CheckCheck size={14} />
            Mark all read
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div
          className="flex flex-col items-center justify-center py-20"
          style={{ color: "var(--text-secondary)" }}
        >
          <Inbox size={40} style={{ marginBottom: 12, opacity: 0.3 }} />
          <p style={{ fontWeight: 500, marginBottom: 4 }}>All caught up</p>
          <p style={{ fontSize: "12.5px" }}>
            Notifications, mentions, and invitations will appear here.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-0.5">
          {notifications.map((n) => (
            <button
              key={n.id}
              className="sb-item"
              onClick={() => !n.is_read && markRead(n.id)}
              style={{
                padding: "12px",
                opacity: n.is_read ? 0.6 : 1,
                textAlign: "left",
              }}
            >
              {!n.is_read && (
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    background: "var(--accent)",
                    flexShrink: 0,
                  }}
                />
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: n.is_read ? 400 : 500 }}>
                  {n.title}
                </div>
                {n.body && (
                  <div
                    style={{
                      fontSize: "12.5px",
                      color: "var(--text-secondary)",
                      marginTop: 2,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {n.body}
                  </div>
                )}
              </div>
              <span
                style={{
                  fontSize: "11.5px",
                  color: "var(--text-secondary)",
                  flexShrink: 0,
                }}
              >
                {formatRelativeTime(n.created_at)}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
