"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams } from "next/navigation";
import {
  Bot,
  Plus,
  Trash2,
  Power,
  PowerOff,
  Clock,
  Sparkles,
  CheckSquare,
  X,
  FileText,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatRelativeTime } from "@/lib/utils";
import { toast } from "sonner";

interface Agent {
  id: string;
  name: string;
  agent_type: string;
  description: string | null;
  is_active: boolean;
  last_active_at: string | null;
  created_at: string;
}

interface Suggestion {
  id: string;
  agent_id: string;
  suggestion_type: string;
  title: string;
  reasoning: string;
  status: string;
  created_at: string;
}

const typeLabels: Record<string, string> = {
  assistant: "Assistant",
  monitor: "Monitor",
  reviewer: "Reviewer",
  organizer: "Organizer",
  documentation: "Documentation",
  planning: "Planning",
  research: "Research",
  qa: "QA",
};

const typeDescriptions: Record<string, string> = {
  documentation: "Curate docs, find stale & duplicate content",
  planning: "Watch workloads, blockers, deadlines",
  research: "Link new research to projects",
  qa: "Audit specs for inconsistencies",
  assistant: "General-purpose AI helper",
  monitor: "Watch for changes and anomalies",
  reviewer: "Review content and suggest improvements",
  organizer: "Keep workspace organized",
};

const typeColors: Record<string, string> = {
  documentation: "hsl(210 60% 55%)",
  planning: "hsl(38 85% 55%)",
  research: "hsl(280 60% 60%)",
  qa: "hsl(0 65% 55%)",
  assistant: "var(--accent)",
  monitor: "hsl(142 50% 55%)",
  reviewer: "hsl(180 50% 55%)",
  organizer: "hsl(310 50% 55%)",
};

export default function AgentsPage() {
  const params = useParams();
  const workspaceId = params.workspaceId as string;
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);

  const [name, setName] = useState("");
  const [agentType, setAgentType] = useState("documentation");
  const [description, setDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [running, setRunning] = useState(false);

  const load = useCallback(() => {
    api
      .get<Agent[]>(`/api/v1/workspaces/${workspaceId}/agents`)
      .then((data) => {
        setAgents(data);
        if (!selectedId && data.length > 0) setSelectedId(data[0].id);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [workspaceId, selectedId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!selectedId) { setSuggestions([]); return; }
    api
      .get<Suggestion[]>(
        `/api/v1/workspaces/${workspaceId}/agents/${selectedId}/suggestions`,
      )
      .then(setSuggestions)
      .catch(() => setSuggestions([]));
  }, [workspaceId, selectedId]);

  const create = async () => {
    if (!name.trim()) return;
    setCreating(true);
    try {
      await api.post(`/api/v1/workspaces/${workspaceId}/agents`, {
        name: name.trim(),
        agent_type: agentType,
        description: description.trim() || undefined,
      });
      setName("");
      setDescription("");
      setShowCreate(false);
      load();
      toast.success("Agent created");
    } catch {
      toast.error("Failed to create agent");
    } finally {
      setCreating(false);
    }
  };

  const toggleActive = (agent: Agent) => {
    api
      .put(`/api/v1/workspaces/${workspaceId}/agents/${agent.id}`, {
        is_active: !agent.is_active,
      })
      .then(() => {
        load();
        toast.success(agent.is_active ? "Agent paused" : "Agent resumed");
      });
  };

  const deleteAgent = (id: string) => {
    api.delete(`/api/v1/workspaces/${workspaceId}/agents/${id}`).then(() => {
      if (selectedId === id) setSelectedId(null);
      load();
    });
  };

  const runAgent = async (id: string) => {
    setRunning(true);
    try {
      const res = await api.post<{ suggestions_created: number }>(
        `/api/v1/workspaces/${workspaceId}/agents/${id}/run`,
      );
      toast.success(`Agent generated ${res.suggestions_created} suggestion(s)`);
      // Reload suggestions
      api
        .get<Suggestion[]>(
          `/api/v1/workspaces/${workspaceId}/agents/${id}/suggestions`,
        )
        .then(setSuggestions)
        .catch(() => {});
      load();
    } catch {
      toast.error("Agent run failed — is Ollama running?");
    } finally {
      setRunning(false);
    }
  };

  const acceptSuggestion = (suggId: string) => {
    api
      .post(
        `/api/v1/workspaces/${workspaceId}/agents/${selectedId}/suggestions/${suggId}/accept`,
      )
      .then(() => {
        setSuggestions((prev) =>
          prev.map((s) => (s.id === suggId ? { ...s, status: "accepted" } : s)),
        );
        toast.success("Suggestion accepted");
      })
      .catch(() => toast.error("Failed to accept"));
  };

  const dismissSuggestion = (suggId: string) => {
    api
      .post(
        `/api/v1/workspaces/${workspaceId}/agents/${selectedId}/suggestions/${suggId}/dismiss`,
      )
      .then(() => {
        setSuggestions((prev) =>
          prev.map((s) => (s.id === suggId ? { ...s, status: "dismissed" } : s)),
        );
        toast.success("Suggestion dismissed");
      })
      .catch(() => toast.error("Failed to dismiss"));
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      </div>
    );
  }

  const selected = selectedId ? agents.find((a) => a.id === selectedId) : null;
  const pending = suggestions.filter((s) => s.status === "pending");
  const resolved = suggestions.filter((s) => s.status !== "pending");

  return (
    <div style={{ padding: "36px 32px 80px", height: "100%" }}>
      {/* Header */}
      <div className="flex items-center justify-between" style={{ marginBottom: 6, maxWidth: 1100 }}>
        <div>
          <h1 className="font-heading" style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em" }}>
            Agents
          </h1>
          <p style={{ fontSize: "13px", color: "var(--text-secondary)", marginTop: 4 }}>
            Background AI workers that monitor your workspace and suggest changes.
          </p>
        </div>
        <button className="tb-btn primary" onClick={() => setShowCreate(true)}>
          <Plus size={14} />
          New agent
        </button>
      </div>

      {agents.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20" style={{ color: "var(--text-secondary)" }}>
          <Bot size={40} style={{ marginBottom: 12, opacity: 0.3 }} />
          <p style={{ fontWeight: 500, marginBottom: 4 }}>No agents yet</p>
          <p style={{ fontSize: "12.5px" }}>Create autonomous agents with permissions and memory.</p>
        </div>
      ) : (
        <div className="flex gap-5" style={{ marginTop: 22, maxWidth: 1100 }}>
          {/* Agent list */}
          <div className="flex flex-col gap-1.5" style={{ width: 280, flexShrink: 0 }}>
            {agents.map((agent) => {
              const color = typeColors[agent.agent_type] || "var(--accent)";
              return (
                <div
                  key={agent.id}
                  className="rounded-[var(--r-md)]"
                  style={{
                    padding: "10px 12px",
                    background: selectedId === agent.id ? "var(--bg-hover)" : "transparent",
                    border: `1px solid ${selectedId === agent.id ? "var(--border-interactive)" : "transparent"}`,
                    cursor: "pointer",
                    transition: "all 0.12s",
                  }}
                  onClick={() => setSelectedId(agent.id)}
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className="grid place-items-center rounded"
                      style={{ width: 30, height: 30, background: `${color}18`, color, flexShrink: 0 }}
                    >
                      <Sparkles size={14} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {agent.name}
                      </div>
                      <div className="flex items-center gap-1.5" style={{ fontSize: "11px", color: "var(--text-tertiary)" }}>
                        <span style={{ textTransform: "capitalize" }}>{typeLabels[agent.agent_type] || agent.agent_type}</span>
                        <span>·</span>
                        <span>{agent.last_active_at ? formatRelativeTime(agent.last_active_at) : "never"}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: "50%",
                          background: agent.is_active ? "hsl(142 50% 55%)" : "var(--text-tertiary)",
                        }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Agent detail */}
          {selected ? (
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                className="rounded-[var(--r-lg)]"
                style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", padding: 20 }}
              >
                {/* Detail header */}
                <div className="flex items-start gap-3" style={{ marginBottom: 16 }}>
                  <div
                    className="grid place-items-center rounded-lg"
                    style={{
                      width: 44,
                      height: 44,
                      background: `${typeColors[selected.agent_type] || "var(--accent)"}18`,
                      color: typeColors[selected.agent_type] || "var(--accent)",
                      flexShrink: 0,
                    }}
                  >
                    <Sparkles size={20} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div className="font-heading" style={{ fontSize: 19, fontWeight: 600 }}>{selected.name}</div>
                    <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                      {selected.description || typeDescriptions[selected.agent_type] || "AI agent"}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      className="tb-btn primary"
                      style={{ fontSize: 12, padding: "5px 14px" }}
                      disabled={running}
                      onClick={() => runAgent(selected.id)}
                    >
                      {running ? (
                        <span className="h-3 w-3 animate-spin rounded-full border border-current border-t-transparent inline-block" style={{ marginRight: 4 }} />
                      ) : (
                        <Sparkles size={12} style={{ marginRight: 4 }} />
                      )}
                      {running ? "Running..." : "Run now"}
                    </button>
                    <span style={{ fontSize: "12.5px" }}>{selected.is_active ? "Active" : "Paused"}</span>
                    <button
                      onClick={() => toggleActive(selected)}
                      className="rounded-full"
                      style={{
                        width: 40,
                        height: 22,
                        background: selected.is_active ? "var(--accent)" : "var(--bg-overlay)",
                        border: `1px solid ${selected.is_active ? "var(--accent)" : "var(--border-subtle)"}`,
                        position: "relative",
                        cursor: "pointer",
                        transition: "all 0.2s",
                      }}
                    >
                      <div
                        style={{
                          width: 16,
                          height: 16,
                          borderRadius: "50%",
                          background: "white",
                          position: "absolute",
                          top: 2,
                          left: selected.is_active ? 20 : 2,
                          transition: "left 0.2s",
                        }}
                      />
                    </button>
                  </div>
                </div>

                {/* Permissions */}
                <div style={{ marginBottom: 18 }}>
                  <div style={{ fontSize: "11.5px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--text-secondary)", marginBottom: 8 }}>
                    Permissions
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {["Read pages", "Read tasks", "Generate suggestions"].map((perm) => (
                      <div
                        key={perm}
                        className="flex items-center gap-1.5 rounded px-2.5 py-1 text-xs"
                        style={{ background: "var(--bg-overlay)", color: "var(--text-secondary)" }}
                      >
                        <CheckSquare size={11} style={{ color: "var(--accent)" }} />
                        {perm}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Pending suggestions */}
                <div style={{ marginBottom: 18 }}>
                  <div style={{ fontSize: "11.5px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--text-secondary)", marginBottom: 10 }}>
                    Pending suggestions <span style={{ color: "var(--accent)" }}>{pending.length}</span>
                  </div>
                  {pending.length === 0 ? (
                    <div style={{ padding: "20px 0", textAlign: "center", color: "var(--text-tertiary)", fontSize: 13 }}>
                      Nothing pending — agent&apos;s caught up.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {pending.map((s) => (
                        <div
                          key={s.id}
                          className="rounded-[var(--r-md)]"
                          style={{ padding: "12px 14px", background: "var(--bg-overlay)", border: "1px solid var(--border-subtle)" }}
                        >
                          <div
                            className="rounded px-1.5 py-0.5 text-[10px] font-medium inline-block"
                            style={{ background: "var(--accent-dim)", color: "var(--accent)", marginBottom: 6, textTransform: "capitalize" }}
                          >
                            {s.suggestion_type.replace(/_/g, " ")}
                          </div>
                          <h4 style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 4 }}>{s.title}</h4>
                          <p style={{ fontSize: 12.5, color: "var(--text-secondary)", lineHeight: 1.5, marginBottom: 8 }}>
                            {s.reasoning}
                          </p>
                          <div className="flex items-center gap-2">
                            <button
                              className="tb-btn primary"
                              style={{ fontSize: 12, padding: "4px 12px" }}
                              onClick={() => acceptSuggestion(s.id)}
                            >
                              Accept
                            </button>
                            <button
                              className="rounded px-3 py-1 text-xs"
                              style={{ background: "var(--bg-overlay)", border: "1px solid var(--border-subtle)", color: "var(--text-secondary)" }}
                              onClick={() => dismissSuggestion(s.id)}
                            >
                              Dismiss
                            </button>
                            <span style={{ marginLeft: "auto", fontSize: "11px", color: "var(--text-tertiary)" }}>
                              {formatRelativeTime(s.created_at)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Recent activity */}
                {resolved.length > 0 && (
                  <div>
                    <div style={{ fontSize: "11.5px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--text-secondary)", marginBottom: 8 }}>
                      Recent activity
                    </div>
                    <div className="flex flex-col gap-1">
                      {resolved.slice(0, 8).map((s) => (
                        <div
                          key={s.id}
                          className="flex items-center gap-2.5 rounded py-1.5 px-2"
                          style={{ fontSize: 13 }}
                        >
                          {s.status === "accepted" ? (
                            <CheckCircle2 size={13} style={{ color: "hsl(142 50% 55%)", flexShrink: 0 }} />
                          ) : (
                            <XCircle size={13} style={{ color: "var(--text-tertiary)", flexShrink: 0 }} />
                          )}
                          <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {s.title}
                          </span>
                          <span style={{ fontSize: "11px", color: "var(--text-tertiary)", flexShrink: 0 }}>
                            {formatRelativeTime(s.created_at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Delete */}
                <div style={{ borderTop: "1px solid var(--border-subtle)", marginTop: 16, paddingTop: 14 }}>
                  <button
                    className="flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs transition-colors"
                    style={{ color: "var(--destructive)", background: "hsla(0 65% 55% / 0.08)", border: "1px solid hsla(0 65% 55% / 0.15)" }}
                    onClick={() => deleteAgent(selected.id)}
                  >
                    <Trash2 size={12} />
                    Delete agent
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center" style={{ flex: 1, color: "var(--text-tertiary)" }}>
              <Bot size={32} style={{ opacity: 0.3, marginBottom: 8 }} />
              <p style={{ fontSize: 13 }}>Select an agent to view details</p>
            </div>
          )}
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
              width: "min(480px, 90vw)",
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
                Create AI agent
              </h2>
              <button className="tb-btn icon" onClick={() => { setShowCreate(false); setName(""); setDescription(""); }}>
                <X size={14} />
              </button>
            </div>
            <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <label style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
                  Name
                </label>
                <input
                  className="auth-input"
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Documentation Steward"
                />
              </div>
              <div>
                <label style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
                  Type
                </label>
                <div className="flex flex-col gap-1.5">
                  {["documentation", "planning", "research", "qa"].map((t) => (
                    <label
                      key={t}
                      className="flex items-start gap-3 rounded-[var(--r-md)] p-3"
                      style={{
                        background: agentType === t ? "var(--accent-dim)" : "var(--bg-overlay)",
                        border: `1px solid ${agentType === t ? "var(--accent)" : "var(--border-subtle)"}`,
                        cursor: "pointer",
                        transition: "all 0.12s",
                      }}
                    >
                      <input
                        type="radio"
                        name="agent-type"
                        checked={agentType === t}
                        onChange={() => setAgentType(t)}
                        style={{ marginTop: 2, accentColor: "var(--accent)" }}
                      />
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 600, textTransform: "capitalize" }}>{t}</div>
                        <div style={{ fontSize: "11.5px", color: "var(--text-secondary)" }}>
                          {typeDescriptions[t]}
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
                  Permissions
                </label>
                <div className="flex flex-col gap-1.5">
                  {["Read pages", "Read tasks", "Read meetings", "Generate suggestions (always opt-in to apply)"].map(
                    (p, i) => (
                      <label key={p} className="flex items-center gap-2" style={{ fontSize: 13 }}>
                        <input
                          type="checkbox"
                          defaultChecked={i === 0 || i === 3}
                          style={{ accentColor: "var(--accent)" }}
                        />
                        {p}
                      </label>
                    ),
                  )}
                </div>
              </div>
            </div>
            <div
              className="flex justify-end gap-2"
              style={{ padding: "14px 20px", borderTop: "1px solid var(--border-subtle)" }}
            >
              <button
                className="rounded px-3 py-1.5 text-sm"
                style={{ background: "var(--bg-overlay)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }}
                onClick={() => { setShowCreate(false); setName(""); setDescription(""); }}
              >
                Cancel
              </button>
              <button
                className="tb-btn primary"
                disabled={!name.trim() || creating}
                onClick={create}
                style={!name.trim() ? { opacity: 0.5 } : {}}
              >
                {creating ? <span className="auth-spinner" /> : "Create agent"}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
