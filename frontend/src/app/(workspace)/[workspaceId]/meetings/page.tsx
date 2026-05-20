"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Plus,
  Video,
  Mic,
  Sliders,
  WifiOff,
  Sparkles,
  FileText,
  ChevronRight,
  X,
  Trash2,
} from "lucide-react";
import { useWorkspaceStore } from "@/stores/workspace";
import { useUndoStore } from "@/stores/undo";
import { api } from "@/lib/api";

interface Meeting {
  id: string;
  title: string;
  description: string | null;
  mode: string;
  status: string;
  scheduled_at: string;
  ended_at: string | null;
  agenda_items: { id: string; text: string; completed: boolean }[];
  action_items: unknown[];
  notes: string;
  participant_count: number;
  created_at: string;
}

const MODE_CONFIG: Record<string, { icon: typeof Video; color: string; bg: string }> = {
  standup: { icon: Mic, color: "hsl(180 50% 55%)", bg: "hsla(180 50% 55% / 0.15)" },
  planning: { icon: Sliders, color: "hsl(38 85% 58%)", bg: "hsla(38 85% 58% / 0.15)" },
  incident: { icon: WifiOff, color: "hsl(0 65% 60%)", bg: "hsla(0 65% 60% / 0.15)" },
  brainstorm: { icon: Sparkles, color: "var(--accent)", bg: "var(--accent-dim)" },
  general: { icon: FileText, color: "var(--text-secondary)", bg: "var(--bg-overlay)" },
};

export default function MeetingsPage() {
  const params = useParams();
  const router = useRouter();
  const workspaceId = params.workspaceId as string;
  const members = useWorkspaceStore((s) => s.members);
  const undoPush = useUndoStore((s) => s.push);

  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [mode, setMode] = useState("general");
  const [scheduledAt, setScheduledAt] = useState("");
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const data = await api.get<Meeting[]>(`/api/v1/workspaces/${workspaceId}/meetings`);
      setMeetings(data);
    } catch {}
  }, [workspaceId]);

  useEffect(() => { load(); }, [load]);

  const [error, setError] = useState("");

  const create = async () => {
    if (!title.trim() || !scheduledAt) {
      setError(!title.trim() ? "Title is required" : "Date/time is required");
      return;
    }
    setError("");
    try {
      const meeting = await api.post<Meeting>(`/api/v1/workspaces/${workspaceId}/meetings`, {
        title: title.trim(),
        description: description.trim() || null,
        mode,
        scheduled_at: new Date(scheduledAt).toISOString(),
        participant_ids: selectedParticipants,
      });
      setMeetings((prev) => [meeting, ...prev]);
      setCreating(false);
      setTitle("");
      setDescription("");
      setMode("general");
      setScheduledAt("");
      setSelectedParticipants([]);
      undoPush({
        label: `Meeting "${meeting.title}" created`,
        localUndo: () => {
          api.delete(`/api/v1/workspaces/${workspaceId}/meetings/${meeting.id}`).catch(() => {});
          setMeetings((prev) => prev.filter((m) => m.id !== meeting.id));
        },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create meeting");
    }
  };

  const deleteMeeting = async (id: string, meetingTitle: string) => {
    setMeetings((prev) => prev.filter((m) => m.id !== id));
    await api.delete(`/api/v1/workspaces/${workspaceId}/meetings/${id}`);
    undoPush({
      label: `Meeting "${meetingTitle}" deleted`,
      localUndo: () => {
        load();
      },
    });
  };

  const now = new Date();
  const live = meetings.filter((m) => m.status === "live");
  const upcoming = meetings.filter((m) => m.status === "scheduled" && new Date(m.scheduled_at) >= now);
  const past = meetings.filter((m) => m.status === "ended" || (m.status === "scheduled" && new Date(m.scheduled_at) < now));

  const formatTime = (dateStr: string) => {
    const d = new Date(dateStr);
    const now = new Date();
    const diff = d.getTime() - now.getTime();
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    if (days === 0) return `Today at ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    if (days === 1) return `Tomorrow at ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    if (days === -1) return "Yesterday";
    return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  };

  const MeetingCard = ({ meeting }: { meeting: Meeting }) => {
    const cfg = MODE_CONFIG[meeting.mode] || MODE_CONFIG.general;
    const Icon = cfg.icon;
    return (
      <div
        className="mt-card"
        onClick={() => router.push(`/${workspaceId}/meetings/${meeting.id}`)}
      >
        <div className="mt-icon" style={{ background: cfg.bg, color: cfg.color }}>
          <Icon size={15} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="mt-title">{meeting.title}</span>
            <span className="mt-mode" style={{ background: cfg.bg, color: cfg.color }}>{meeting.mode}</span>
            {meeting.status === "live" && (
              <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 600, color: "var(--success)" }}>
                <span className="mt-live-dot" /> Live
              </span>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>
            <span>{formatTime(meeting.scheduled_at)}</span>
            <span style={{ color: "var(--text-tertiary)" }}>·</span>
            <span>{meeting.participant_count} participant{meeting.participant_count !== 1 ? "s" : ""}</span>
          </div>
        </div>
        <button
          className="tb-btn icon"
          style={{ opacity: 0.4 }}
          onClick={(e) => { e.stopPropagation(); deleteMeeting(meeting.id, meeting.title); }}
          title="Delete meeting"
        >
          <Trash2 size={13} />
        </button>
        <ChevronRight size={14} style={{ color: "var(--text-tertiary)" }} />
      </div>
    );
  };

  return (
    <div className="mt-list">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <div>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: 22, fontWeight: 600, margin: 0 }}>Meetings</h1>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>
            Structured sessions with notes, action items, and decisions.
          </p>
        </div>
        <button className="tb-btn primary" onClick={() => setCreating(true)}>
          <Plus size={14} /> Schedule meeting
        </button>
      </div>

      {creating && (
        <div className="mt-create-modal">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>New Meeting</h3>
            <button className="tb-btn icon" onClick={() => setCreating(false)}><X size={14} /></button>
          </div>
          <input
            type="text"
            placeholder="Meeting title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-input"
            autoFocus
          />
          <textarea
            placeholder="Description (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-input"
            rows={2}
            style={{ resize: "vertical" }}
          />
          <div style={{ display: "flex", gap: 10 }}>
            <div style={{ flex: 1 }}>
              <label className="mt-label">Mode</label>
              <select value={mode} onChange={(e) => setMode(e.target.value)} className="mt-input">
                <option value="general">General</option>
                <option value="standup">Standup</option>
                <option value="planning">Planning</option>
                <option value="incident">Incident</option>
                <option value="brainstorm">Brainstorm</option>
              </select>
            </div>
            <div style={{ flex: 1 }}>
              <label className="mt-label">Scheduled at</label>
              <input
                type="datetime-local"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                className="mt-input"
              />
            </div>
          </div>
          <div>
            <label className="mt-label">Participants</label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {members.map((m) => {
                const selected = selectedParticipants.includes(m.user_id);
                return (
                  <button
                    key={m.user_id}
                    className="mt-participant-chip"
                    style={{
                      background: selected ? "var(--accent-dim)" : "var(--bg-overlay)",
                      color: selected ? "var(--accent)" : "var(--text-secondary)",
                      borderColor: selected ? "var(--accent)" : "var(--border-subtle)",
                    }}
                    onClick={() => {
                      setSelectedParticipants((prev) =>
                        selected ? prev.filter((id) => id !== m.user_id) : [...prev, m.user_id]
                      );
                    }}
                  >
                    <span
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: "50%",
                        background: m.avatar_color || "var(--accent)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 10,
                        fontWeight: 600,
                        color: "#fff",
                      }}
                    >
                      {m.display_name?.[0]?.toUpperCase() || "?"}
                    </span>
                    {m.display_name}
                  </button>
                );
              })}
            </div>
          </div>
          {error && (
            <div style={{ fontSize: 12, color: "var(--destructive)", padding: "6px 0" }}>{error}</div>
          )}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
            <button className="tb-btn" onClick={() => { setCreating(false); setError(""); }}>Cancel</button>
            <button className="tb-btn primary" onClick={create}>
              Create meeting
            </button>
          </div>
        </div>
      )}

      {live.length > 0 && (
        <div>
          <div className="mt-section-title"><span className="mt-live-dot" /> Live now</div>
          <div className="mt-cards">{live.map((m) => <MeetingCard key={m.id} meeting={m} />)}</div>
        </div>
      )}

      <div>
        <div className="mt-section-title">Upcoming</div>
        <div className="mt-cards">
          {upcoming.length > 0 ? upcoming.map((m) => <MeetingCard key={m.id} meeting={m} />) : (
            <div style={{ padding: 18, color: "var(--text-disabled)", fontSize: 13.5 }}>No upcoming meetings.</div>
          )}
        </div>
      </div>

      {past.length > 0 && (
        <div>
          <div className="mt-section-title">Past</div>
          <div className="mt-cards">{past.map((m) => <MeetingCard key={m.id} meeting={m} />)}</div>
        </div>
      )}
    </div>
  );
}
