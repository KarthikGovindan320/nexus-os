"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams } from "next/navigation";
import {
  Scale,
  Plus,
  Trash2,
  Clock,
  ChevronLeft,
  Sparkles,
  X,
  Edit3,
  Link2,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatRelativeTime } from "@/lib/utils";
import { toast } from "sonner";
import { useUndoStore } from "@/stores/undo";
import { useWorkspaceStore, type WorkspaceMember } from "@/stores/workspace";

interface Decision {
  id: string;
  title: string;
  summary: string;
  rationale: string | null;
  status: string;
  source_type: string;
  decided_at: string;
  created_at: string;
}

const statusColors: Record<string, { bg: string; fg: string }> = {
  active: { bg: "hsla(142 50% 55% / 0.15)", fg: "hsl(142 50% 65%)" },
  superseded: { bg: "hsla(40 80% 55% / 0.15)", fg: "hsl(40 80% 65%)" },
  reversed: { bg: "hsla(0 65% 55% / 0.15)", fg: "hsl(0 65% 70%)" },
  archived: { bg: "hsla(210 10% 50% / 0.15)", fg: "var(--text-secondary)" },
};

const statusOptions = ["all", "active", "superseded", "reversed", "archived"];
const sourceOptions = ["all", "manual", "meeting", "workflow", "ai_extracted"];

function formatDecisionDate(dateStr: string) {
  const d = new Date(dateStr);
  return {
    day: d.getDate().toString(),
    month: d.toLocaleDateString("en-US", { month: "short" }),
    full: d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
  };
}

export default function DecisionsPage() {
  const params = useParams();
  const workspaceId = params.workspaceId as string;
  const undoPush = useUndoStore((s) => s.push);
  const members = useWorkspaceStore((s) => s.members);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterSource, setFilterSource] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [rationale, setRationale] = useState("");
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [memberDropdownOpen, setMemberDropdownOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => {
    const p: Record<string, string> = {};
    if (filterStatus !== "all") p.status = filterStatus;
    api
      .get<Decision[]>(`/api/v1/workspaces/${workspaceId}/decisions`, p)
      .then(setDecisions)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [workspaceId, filterStatus]);

  useEffect(() => { load(); }, [load]);

  const filtered = filterSource === "all"
    ? decisions
    : decisions.filter((d) => d.source_type === filterSource);

  const selected = selectedId ? decisions.find((d) => d.id === selectedId) : null;

  const create = async () => {
    if (!title.trim() || !summary.trim()) return;
    setCreating(true);
    try {
      const participants = selectedMembers.map((uid) => {
        const m = members.find((mm) => mm.user_id === uid);
        return { user_id: uid, display_name: m?.display_name || "" };
      });
      const created = await api.post<Decision>(`/api/v1/workspaces/${workspaceId}/decisions`, {
        title: title.trim(),
        summary: summary.trim(),
        rationale: rationale.trim() || null,
        participants,
      });
      setTitle("");
      setSummary("");
      setRationale("");
      setSelectedMembers([]);
      setShowCreate(false);
      load();
      toast.success("Decision recorded");
      undoPush({
        label: `Created decision "${created.title}"`,
        localUndo: () => {
          api.delete(`/api/v1/workspaces/${workspaceId}/decisions/${created.id}`).catch(() => {});
          setDecisions((prev) => prev.filter((d) => d.id !== created.id));
        },
      });
    } catch {
      toast.error("Failed to create decision");
    } finally {
      setCreating(false);
    }
  };

  const deleteDecision = (id: string) => {
    const deleted = decisions.find((d) => d.id === id);
    api.delete(`/api/v1/workspaces/${workspaceId}/decisions/${id}`).then(() => {
      if (selectedId === id) setSelectedId(null);
      load();
      if (deleted) {
        undoPush({
          label: `Deleted decision "${deleted.title}"`,
          localUndo: () => {
            setDecisions((prev) => [...prev, deleted]);
          },
        });
      }
    });
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      </div>
    );
  }

  // Detail view
  if (selected) {
    const sc = statusColors[selected.status] || statusColors.active;
    const dt = formatDecisionDate(selected.decided_at);
    return (
      <div style={{ maxWidth: 860, margin: "0 auto", padding: "36px 32px 80px" }}>
        <button
          className="flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium transition-colors"
          style={{
            background: "var(--bg-overlay)",
            border: "1px solid var(--border-subtle)",
            color: "var(--text-secondary)",
            marginBottom: 20,
          }}
          onClick={() => setSelectedId(null)}
        >
          <ChevronLeft size={13} />
          Back to decisions
        </button>

        <div className="flex items-start justify-between gap-3" style={{ marginBottom: 24 }}>
          <div>
            <span
              className="inline-block rounded px-2 py-0.5 text-[11px] font-medium mb-2"
              style={{ background: sc.bg, color: sc.fg, textTransform: "capitalize" }}
            >
              {selected.status}
            </span>
            <h1
              className="font-heading"
              style={{ fontSize: 26, fontWeight: 600, letterSpacing: "-0.02em", marginBottom: 8 }}
            >
              {selected.title}
            </h1>
            <div className="flex items-center gap-2.5" style={{ fontSize: "12.5px", color: "var(--text-secondary)" }}>
              <span>{dt.full}</span>
              <span>·</span>
              <span style={{ textTransform: "capitalize" }}>{selected.source_type.replace(/_/g, " ")}</span>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              className="tb-btn icon"
              title="Delete"
              style={{ color: "var(--text-tertiary)" }}
              onClick={() => deleteDecision(selected.id)}
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>

        <div
          className="rounded-[var(--r-lg)] p-5 mb-4"
          style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)" }}
        >
          <h3
            style={{
              fontSize: 12,
              fontWeight: 600,
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              color: "var(--text-secondary)",
              marginBottom: 8,
            }}
          >
            Summary
          </h3>
          <p style={{ fontSize: 15, lineHeight: 1.6 }}>{selected.summary}</p>
        </div>

        {selected.rationale && (
          <div
            className="rounded-[var(--r-lg)] p-5 mb-4"
            style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)" }}
          >
            <h3
              style={{
                fontSize: 12,
                fontWeight: 600,
                textTransform: "uppercase",
                letterSpacing: "0.06em",
                color: "var(--text-secondary)",
                marginBottom: 8,
              }}
            >
              Rationale
            </h3>
            <p style={{ fontSize: 14, lineHeight: 1.7, color: "var(--text-primary)" }}>
              {selected.rationale}
            </p>
          </div>
        )}

        <div style={{ fontSize: "11.5px", color: "var(--text-tertiary)" }}>
          Created {formatRelativeTime(selected.created_at)}
        </div>
      </div>
    );
  }

  // List view
  return (
    <div style={{ maxWidth: 860, margin: "0 auto", padding: "36px 32px 80px" }}>
      {/* Header */}
      <div className="flex items-center justify-between" style={{ marginBottom: 6 }}>
        <div>
          <h1 className="font-heading" style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em" }}>
            Decisions
          </h1>
          <p style={{ fontSize: "13px", color: "var(--text-secondary)", marginTop: 4 }}>
            Every commitment your team has made — preserved, queryable, never lost.
          </p>
        </div>
        <button className="tb-btn primary" onClick={() => setShowCreate(true)}>
          <Plus size={14} />
          Record decision
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2.5" style={{ marginTop: 18, marginBottom: 22 }}>
        <div className="flex items-center gap-2">
          <span style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.06em", width: 52 }}>
            Status
          </span>
          <div className="flex gap-1">
            {statusOptions.map((s) => (
              <button
                key={s}
                onClick={() => setFilterStatus(s)}
                className="rounded px-2.5 py-1 text-xs font-medium transition-colors"
                style={{
                  background: filterStatus === s ? "var(--accent-dim)" : "var(--bg-overlay)",
                  color: filterStatus === s ? "var(--accent)" : "var(--text-secondary)",
                  border: `1px solid ${filterStatus === s ? "var(--accent)" : "var(--border-subtle)"}`,
                  textTransform: "capitalize",
                }}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.06em", width: 52 }}>
            Source
          </span>
          <div className="flex gap-1">
            {sourceOptions.map((s) => (
              <button
                key={s}
                onClick={() => setFilterSource(s)}
                className="rounded px-2.5 py-1 text-xs font-medium transition-colors"
                style={{
                  background: filterSource === s ? "var(--accent-dim)" : "var(--bg-overlay)",
                  color: filterSource === s ? "var(--accent)" : "var(--text-secondary)",
                  border: `1px solid ${filterSource === s ? "var(--accent)" : "var(--border-subtle)"}`,
                  textTransform: "capitalize",
                }}
              >
                {s.replace(/_/g, " ")}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Timeline */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20" style={{ color: "var(--text-secondary)" }}>
          <Scale size={40} style={{ marginBottom: 12, opacity: 0.3 }} />
          <p style={{ fontWeight: 500, marginBottom: 4 }}>No decisions yet</p>
          <p style={{ fontSize: "12.5px" }}>Record your first decision to start the log.</p>
        </div>
      ) : (
        <div className="flex flex-col">
          {filtered.map((d, i) => {
            const sc = statusColors[d.status] || statusColors.active;
            const dt = formatDecisionDate(d.decided_at);
            return (
              <div
                key={d.id}
                className="flex gap-4"
                style={{ cursor: "pointer" }}
                onClick={() => setSelectedId(d.id)}
              >
                {/* Date column */}
                <div style={{ width: 44, textAlign: "center", flexShrink: 0, paddingTop: 2 }}>
                  <div style={{ fontSize: 18, fontWeight: 600 }}>{dt.day}</div>
                  <div style={{ fontSize: "11px", color: "var(--text-secondary)", textTransform: "uppercase" }}>
                    {dt.month}
                  </div>
                </div>

                {/* Spine */}
                <div className="flex flex-col items-center" style={{ width: 20, flexShrink: 0 }}>
                  <div
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      background: sc.fg,
                      marginTop: 6,
                      flexShrink: 0,
                    }}
                  />
                  {i < filtered.length - 1 && (
                    <div
                      style={{
                        width: 2,
                        flex: 1,
                        background: "var(--border-subtle)",
                        marginTop: 4,
                      }}
                    />
                  )}
                </div>

                {/* Card */}
                <div
                  className="rounded-[var(--r-lg)]"
                  style={{
                    flex: 1,
                    background: "var(--bg-surface)",
                    border: "1px solid var(--border-subtle)",
                    padding: "14px 16px",
                    marginBottom: 12,
                    transition: "border-color 0.15s",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = "var(--border-interactive)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = "var(--border-subtle)";
                  }}
                >
                  <div className="flex items-center gap-2 mb-1.5">
                    <h3 style={{ fontSize: 15, fontWeight: 600, flex: 1, minWidth: 0 }}>{d.title}</h3>
                    <span
                      className="rounded px-1.5 py-0.5 text-[11px] font-medium"
                      style={{ background: sc.bg, color: sc.fg, textTransform: "capitalize", flexShrink: 0 }}
                    >
                      {d.status}
                    </span>
                  </div>
                  <p
                    style={{
                      fontSize: 13,
                      color: "var(--text-secondary)",
                      lineHeight: 1.5,
                      marginBottom: 8,
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                    }}
                  >
                    {d.summary}
                  </p>
                  <div className="flex items-center gap-3" style={{ fontSize: "11.5px", color: "var(--text-tertiary)" }}>
                    <span style={{ textTransform: "capitalize" }}>
                      via {d.source_type.replace(/_/g, " ")}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create modal */}
      {showCreate && (
        <>
          <div
            style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 100 }}
            onClick={() => setShowCreate(false)}
          />
          <div
            style={{
              position: "fixed",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--r-lg)",
              width: "min(520px, 90vw)",
              zIndex: 101,
              boxShadow: "var(--shadow-lg)",
              overflow: "hidden",
            }}
          >
            <div
              className="flex items-center justify-between"
              style={{ padding: "16px 20px", borderBottom: "1px solid var(--border-subtle)" }}
            >
              <h2 className="font-heading" style={{ fontSize: 16, fontWeight: 600 }}>
                Record a decision
              </h2>
              <button
                className="tb-btn icon"
                onClick={() => { setShowCreate(false); setTitle(""); setSummary(""); setRationale(""); setSelectedMembers([]); }}
              >
                <X size={14} />
              </button>
            </div>
            <div style={{ padding: "20px", display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <label style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
                  Title
                </label>
                <input
                  className="auth-input"
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Use Yjs CRDTs for collaborative editing"
                />
              </div>
              <div>
                <label style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
                  Summary
                </label>
                <textarea
                  className="auth-input"
                  rows={2}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="The conclusion, in one or two sentences."
                  style={{ resize: "vertical", fontFamily: "inherit" }}
                />
              </div>
              <div>
                <label style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
                  Rationale
                </label>
                <textarea
                  className="auth-input"
                  rows={3}
                  value={rationale}
                  onChange={(e) => setRationale(e.target.value)}
                  placeholder="Why this decision was made."
                  style={{ resize: "vertical", fontFamily: "inherit" }}
                />
              </div>
              {/* Involved members multiselect */}
              <div>
                <label style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
                  Involved Members
                </label>
                <div style={{ position: "relative" }}>
                  <div
                    className="auth-input flex flex-wrap gap-1.5 items-center"
                    style={{ minHeight: 38, cursor: "pointer", padding: "6px 10px" }}
                    onClick={() => setMemberDropdownOpen(!memberDropdownOpen)}
                  >
                    {selectedMembers.length === 0 && (
                      <span style={{ color: "var(--text-tertiary)", fontSize: 13 }}>Select members...</span>
                    )}
                    {selectedMembers.map((uid) => {
                      const m = members.find((mm) => mm.user_id === uid);
                      return (
                        <span
                          key={uid}
                          className="flex items-center gap-1 rounded-full px-2 py-0.5"
                          style={{
                            background: m?.avatar_color ? `${m.avatar_color}25` : "var(--bg-overlay)",
                            fontSize: 12,
                            fontWeight: 500,
                          }}
                        >
                          <span
                            style={{
                              width: 14,
                              height: 14,
                              borderRadius: "50%",
                              background: m?.avatar_color || "var(--accent)",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontSize: 8,
                              color: "white",
                              fontWeight: 600,
                              flexShrink: 0,
                            }}
                          >
                            {(m?.display_name || "?")[0].toUpperCase()}
                          </span>
                          {m?.display_name || uid.slice(0, 8)}
                          <button
                            style={{ background: "none", border: "none", cursor: "pointer", padding: 0, display: "flex", color: "var(--text-tertiary)" }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedMembers((prev) => prev.filter((id) => id !== uid));
                            }}
                          >
                            <X size={10} />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                  {memberDropdownOpen && (
                    <>
                      <div
                        style={{ position: "fixed", inset: 0, zIndex: 50 }}
                        onClick={() => setMemberDropdownOpen(false)}
                      />
                      <div
                        style={{
                          position: "absolute",
                          top: "calc(100% + 4px)",
                          left: 0,
                          right: 0,
                          maxHeight: 180,
                          overflowY: "auto",
                          background: "var(--bg-surface)",
                          border: "1px solid var(--border-subtle)",
                          borderRadius: "var(--r-md)",
                          boxShadow: "var(--shadow-lg)",
                          zIndex: 51,
                          padding: 4,
                        }}
                      >
                        {members.map((m) => {
                          const isSelected = selectedMembers.includes(m.user_id);
                          return (
                            <div
                              key={m.user_id}
                              className="flex items-center gap-2 rounded px-2.5 py-1.5"
                              style={{
                                cursor: "pointer",
                                fontSize: 13,
                                background: isSelected ? "var(--accent-dim)" : "transparent",
                                transition: "background 0.1s",
                              }}
                              onClick={() => {
                                setSelectedMembers((prev) =>
                                  isSelected
                                    ? prev.filter((id) => id !== m.user_id)
                                    : [...prev, m.user_id],
                                );
                              }}
                              onMouseEnter={(e) => { if (!isSelected) e.currentTarget.style.background = "var(--bg-overlay)"; }}
                              onMouseLeave={(e) => { if (!isSelected) e.currentTarget.style.background = "transparent"; }}
                            >
                              <span
                                style={{
                                  width: 20,
                                  height: 20,
                                  borderRadius: "50%",
                                  background: m.avatar_color || "var(--accent)",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  fontSize: 10,
                                  color: "white",
                                  fontWeight: 600,
                                  flexShrink: 0,
                                }}
                              >
                                {m.display_name[0].toUpperCase()}
                              </span>
                              <span style={{ flex: 1 }}>{m.display_name}</span>
                              {isSelected && (
                                <span style={{ color: "var(--accent)", fontSize: 12, fontWeight: 600 }}>✓</span>
                              )}
                            </div>
                          );
                        })}
                        {members.length === 0 && (
                          <div style={{ padding: "8px 12px", fontSize: 12.5, color: "var(--text-tertiary)", textAlign: "center" }}>
                            No members found
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
              <div
                className="flex items-center gap-2 rounded"
                style={{
                  fontSize: "12px",
                  color: "var(--text-secondary)",
                  padding: "8px 10px",
                  background: "var(--bg-overlay)",
                }}
              >
                <Sparkles size={12} style={{ color: "var(--accent)", flexShrink: 0 }} />
                Nexus will auto-extract participants and suggest links to related pages.
              </div>
            </div>
            <div
              className="flex justify-end gap-2"
              style={{ padding: "14px 20px", borderTop: "1px solid var(--border-subtle)" }}
            >
              <button
                className="rounded px-3 py-1.5 text-sm"
                style={{ background: "var(--bg-overlay)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }}
                onClick={() => { setShowCreate(false); setTitle(""); setSummary(""); setRationale(""); setSelectedMembers([]); }}
              >
                Cancel
              </button>
              <button
                className="tb-btn primary"
                disabled={!title.trim() || !summary.trim() || creating}
                onClick={create}
                style={(!title.trim() || !summary.trim()) ? { opacity: 0.5 } : {}}
              >
                {creating ? <span className="auth-spinner" /> : "Save decision"}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
