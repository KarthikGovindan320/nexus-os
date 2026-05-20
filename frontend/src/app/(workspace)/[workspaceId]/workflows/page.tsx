"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useParams } from "next/navigation";
import {
  Workflow,
  Plus,
  Trash2,
  Play,
  Pause,
  Clock,
  Zap,
  ChevronLeft,
  ChevronRight,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Save,
  Sparkles,
  Sliders,
  CheckSquare,
  User,
  Inbox,
  Search,
  FileText,
  Mic,
  RotateCcw,
  Square,
  Settings,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatRelativeTime } from "@/lib/utils";
import { toast } from "sonner";
import { useUndoStore } from "@/stores/undo";

/* ── Types ── */
interface WorkflowItem {
  id: string;
  title: string;
  description: string | null;
  workflow_type: string;
  trigger_type: string;
  trigger_config: unknown;
  definition: WorkflowDefinition | null;
  version: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface WfNode {
  id: string;
  type: string;
  label: string;
  subLabel?: string;
  x: number;
  y: number;
  config?: Record<string, string>;
}

interface WfTransition {
  from: string;
  to: string;
  label?: string;
}

interface WorkflowDefinition {
  start: string;
  nodes: WfNode[];
  transitions: WfTransition[];
}

interface WorkflowExecution {
  id: string;
  workflow_id: string;
  workspace_id: string;
  status: string;
  current_node_id: string | null;
  started_at: string;
  completed_at: string | null;
  workflow_version: number;
  failure_reason: string | null;
}

interface ExecutionLog {
  id: string;
  execution_id: string;
  node_id: string;
  event_type: string;
  event_data: { message?: string } | null;
  occurred_at: string;
}

/* ── Node type config ── */
const NODE_TYPE_ICONS: Record<string, React.ComponentType<{ size?: number }>> = {
  trigger: Sparkles,
  condition: Sliders,
  branch: Sliders,
  merge: Sliders,
  loop: RotateCcw,
  approval: CheckSquare,
  review: User,
  assignment: User,
  notification: Inbox,
  summarize: Sparkles,
  classify: Sparkles,
  extract_tasks: CheckSquare,
  semantic_retrieval: Search,
  create_task: Plus,
  update_page: FileText,
  schedule_meeting: Mic,
  trigger_workflow: Sliders,
  end: Square,
};

const NODE_TYPE_COLORS: Record<string, string> = {
  trigger: "var(--accent)",
  condition: "hsl(38, 85%, 58%)",
  branch: "hsl(38, 85%, 58%)",
  merge: "hsl(38, 85%, 58%)",
  loop: "hsl(38, 85%, 58%)",
  approval: "hsl(142, 50%, 55%)",
  review: "hsl(142, 50%, 55%)",
  assignment: "hsl(142, 50%, 55%)",
  notification: "hsl(220, 60%, 55%)",
  summarize: "var(--accent)",
  classify: "var(--accent)",
  extract_tasks: "var(--accent)",
  semantic_retrieval: "var(--accent)",
  create_task: "hsl(180, 50%, 55%)",
  update_page: "hsl(180, 50%, 55%)",
  schedule_meeting: "hsl(180, 50%, 55%)",
  trigger_workflow: "hsl(180, 50%, 55%)",
  end: "hsl(0, 0%, 50%)",
};

const PALETTE_CATEGORIES = [
  { title: "LOGIC", types: ["condition", "branch", "merge", "loop"] },
  { title: "HUMAN", types: ["approval", "review", "assignment", "notification"] },
  { title: "AI", types: ["summarize", "classify", "extract_tasks", "semantic_retrieval"] },
  { title: "WORKSPACE", types: ["create_task", "update_page", "schedule_meeting", "trigger_workflow"] },
];

const triggerColors: Record<string, string> = {
  manual: "hsl(210, 60%, 55%)",
  event: "hsl(38, 85%, 55%)",
  schedule: "hsl(280, 60%, 60%)",
};

/* ── Helpers ── */
function nodeColor(type: string) {
  return NODE_TYPE_COLORS[type] || "var(--accent)";
}

function NodeIcon({ type, size = 12 }: { type: string; size?: number }) {
  const Icon = NODE_TYPE_ICONS[type] || Settings;
  return <Icon size={size} />;
}

/* ── Main Page ── */
export default function WorkflowsPage() {
  const params = useParams();
  const workspaceId = params.workspaceId as string;
  const undoPush = useUndoStore((s) => s.push);

  const [workflows, setWorkflows] = useState<WorkflowItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [triggerType, setTriggerType] = useState("manual");
  const [creating, setCreating] = useState(false);

  // View state: "list" | "builder"
  const [view, setView] = useState<"list" | "builder">("list");
  const [listTab, setListTab] = useState<"workflows" | "executions">("workflows");
  const [allExecutions, setAllExecutions] = useState<WorkflowExecution[]>([]);

  // Builder state
  const [builderId, setBuilderId] = useState<string | null>(null);
  const [executionId, setExecutionId] = useState<string | null>(null);

  const load = useCallback(() => {
    api
      .get<WorkflowItem[]>(`/api/v1/workspaces/${workspaceId}/workflows`)
      .then(setWorkflows)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [workspaceId]);

  useEffect(() => { load(); }, [load]);

  const loadAllExecutions = useCallback(() => {
    Promise.all(
      workflows.map((wf) =>
        api
          .get<WorkflowExecution[]>(
            `/api/v1/workspaces/${workspaceId}/workflows/${wf.id}/executions`
          )
          .catch(() => [] as WorkflowExecution[])
      )
    ).then((results) => {
      const flat = results.flat().sort(
        (a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime()
      );
      setAllExecutions(flat);
    });
  }, [workspaceId, workflows]);

  useEffect(() => {
    if (listTab === "executions" && workflows.length > 0) loadAllExecutions();
  }, [listTab, workflows, loadAllExecutions]);

  const openBuilder = (wfId: string, execId?: string) => {
    setBuilderId(wfId);
    setExecutionId(execId || null);
    setView("builder");
  };

  const create = async () => {
    if (!title.trim()) return;
    setCreating(true);
    try {
      const defaultDef: WorkflowDefinition = {
        start: "n-trigger",
        nodes: [
          { id: "n-trigger", type: "trigger", label: "Trigger", subLabel: triggerType, x: 60, y: 200 },
          { id: "n-end", type: "end", label: "End", x: 400, y: 200 },
        ],
        transitions: [{ from: "n-trigger", to: "n-end" }],
      };
      const created = await api.post<WorkflowItem>(
        `/api/v1/workspaces/${workspaceId}/workflows`,
        {
          title: title.trim(),
          description: description.trim() || undefined,
          trigger_type: triggerType,
          definition: defaultDef,
        }
      );
      setTitle("");
      setDescription("");
      setTriggerType("manual");
      setShowCreate(false);
      load();
      toast.success("Workflow created");
      undoPush({
        label: `Created workflow "${created.title}"`,
        localUndo: () => {
          api.delete(`/api/v1/workspaces/${workspaceId}/workflows/${created.id}`).catch(() => {});
          setWorkflows((prev) => prev.filter((w) => w.id !== created.id));
        },
      });
      openBuilder(created.id);
    } catch {
      toast.error("Failed to create workflow");
    } finally {
      setCreating(false);
    }
  };

  const deleteWorkflow = (id: string) => {
    const deleted = workflows.find((w) => w.id === id);
    api.delete(`/api/v1/workspaces/${workspaceId}/workflows/${id}`).then(() => {
      load();
      if (deleted) {
        undoPush({
          label: `Deleted workflow "${deleted.title}"`,
          localUndo: () => setWorkflows((prev) => [...prev, deleted]),
        });
      }
    });
  };

  const executeWorkflow = async (wfId: string) => {
    try {
      await api.post(`/api/v1/workspaces/${workspaceId}/workflows/${wfId}/execute`, {});
      toast.success("Workflow execution started");
    } catch {
      toast.error("Failed to start execution");
    }
  };

  const toggleActive = (wf: WorkflowItem) => {
    api
      .put(`/api/v1/workspaces/${workspaceId}/workflows/${wf.id}`, {
        is_active: !wf.is_active,
      })
      .then(load);
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      </div>
    );
  }

  if (view === "builder" && builderId) {
    return (
      <WorkflowBuilder
        workspaceId={workspaceId}
        workflowId={builderId}
        executionId={executionId}
        onBack={() => {
          setView("list");
          setBuilderId(null);
          setExecutionId(null);
          load();
        }}
        onExecute={() => executeWorkflow(builderId)}
      />
    );
  }

  /* ── List View ── */
  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: "36px 32px 80px" }}>
      <div className="flex items-center justify-between" style={{ marginBottom: 6 }}>
        <div>
          <h1 className="font-heading" style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em" }}>
            Workflows
          </h1>
          <p style={{ fontSize: "13px", color: "var(--text-secondary)", marginTop: 4 }}>
            Automation, approvals, and event-driven flows for this workspace.
          </p>
        </div>
        <button className="tb-btn primary" onClick={() => setShowCreate(true)}>
          <Plus size={14} /> New workflow
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-0" style={{ borderBottom: "1px solid var(--border-subtle)", marginBottom: 16, marginTop: 16 }}>
        {(["workflows", "executions"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setListTab(t)}
            style={{
              padding: "8px 16px",
              fontSize: 13,
              fontWeight: 500,
              color: listTab === t ? "var(--accent)" : "var(--text-secondary)",
              borderBottom: listTab === t ? "2px solid var(--accent)" : "2px solid transparent",
              background: "none",
              border: "none",
              borderBottomWidth: 2,
              borderBottomStyle: "solid",
              borderBottomColor: listTab === t ? "var(--accent)" : "transparent",
              cursor: "pointer",
              textTransform: "capitalize",
            }}
          >
            {t === "workflows" ? "Definitions" : "Executions"}
            <span
              style={{
                marginLeft: 6,
                fontSize: 11,
                padding: "1px 6px",
                borderRadius: 99,
                background: "var(--bg-overlay)",
                color: "var(--text-tertiary)",
              }}
            >
              {t === "workflows" ? workflows.length : allExecutions.length}
            </span>
          </button>
        ))}
      </div>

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
                Create workflow
              </h2>
              <button className="tb-btn icon" onClick={() => { setShowCreate(false); setTitle(""); setDescription(""); }}>
                <X size={14} />
              </button>
            </div>
            <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <label style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
                  Title
                </label>
                <input
                  className="auth-input"
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. New-page review flow"
                />
              </div>
              <div>
                <label style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
                  Description
                </label>
                <textarea
                  className="auth-input"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What does this workflow automate?"
                  style={{ resize: "vertical", fontFamily: "inherit" }}
                />
              </div>
              <div>
                <label style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
                  Trigger type
                </label>
                <div className="flex gap-2">
                  {(["manual", "event", "schedule"] as const).map((t) => {
                    const tc = triggerColors[t] || "var(--accent)";
                    return (
                      <button
                        key={t}
                        className="flex items-center gap-2 rounded-[var(--r-md)] px-3 py-2.5"
                        style={{
                          flex: 1,
                          background: triggerType === t ? `${tc}15` : "var(--bg-overlay)",
                          border: `1px solid ${triggerType === t ? tc : "var(--border-subtle)"}`,
                          cursor: "pointer",
                          fontSize: 12.5,
                          fontWeight: 500,
                          color: triggerType === t ? tc : "var(--text-secondary)",
                          textTransform: "capitalize",
                        }}
                        onClick={() => setTriggerType(t)}
                      >
                        {t === "manual" ? <Play size={13} /> : t === "event" ? <Zap size={13} /> : <Clock size={13} />}
                        {t}
                      </button>
                    );
                  })}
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
                onClick={() => { setShowCreate(false); setTitle(""); setDescription(""); }}
              >
                Cancel
              </button>
              <button
                className="tb-btn primary"
                disabled={!title.trim() || creating}
                onClick={create}
                style={!title.trim() ? { opacity: 0.5 } : {}}
              >
                {creating ? <span className="auth-spinner" /> : "Create workflow"}
              </button>
            </div>
          </div>
        </>
      )}

      {/* Definitions tab */}
      {listTab === "workflows" && (
        <>
          {workflows.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20" style={{ color: "var(--text-secondary)", marginTop: 20 }}>
              <Workflow size={40} style={{ marginBottom: 12, opacity: 0.3 }} />
              <p style={{ fontWeight: 500, marginBottom: 4 }}>No workflows yet</p>
              <p style={{ fontSize: "12.5px" }}>Create your first automation workflow.</p>
            </div>
          ) : (
            <div className="wf-list">
              {workflows.map((wf) => {
                const tc = triggerColors[wf.trigger_type] || "var(--accent)";
                return (
                  <div
                    key={wf.id}
                    className="wf-card"
                    onClick={() => openBuilder(wf.id)}
                  >
                    <div
                      className="wf-card-icon"
                      style={{ background: tc }}
                    >
                      <Sliders size={16} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="wf-card-title">
                        {wf.title}
                        <span className={`wf-status ${wf.is_active ? "active" : "inactive"}`}>
                          {wf.is_active ? "active" : "inactive"}
                        </span>
                      </div>
                      {wf.description && <div className="wf-card-desc">{wf.description}</div>}
                      <div className="wf-card-meta">
                        <span>
                          <Sparkles size={11} />
                          {wf.trigger_type} trigger
                        </span>
                        <span>v{wf.version}</span>
                        <span>Updated {formatRelativeTime(wf.updated_at)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <button className="tb-btn icon" title="Run" onClick={() => executeWorkflow(wf.id)}>
                        <Play size={14} />
                      </button>
                      <button
                        className="tb-btn icon"
                        title={wf.is_active ? "Deactivate" : "Activate"}
                        onClick={() => toggleActive(wf)}
                      >
                        {wf.is_active ? <Pause size={14} /> : <Play size={14} />}
                      </button>
                      <button
                        className="tb-btn icon"
                        style={{ color: "var(--text-tertiary)" }}
                        title="Delete"
                        onClick={() => deleteWorkflow(wf.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <ChevronRight size={14} style={{ color: "var(--text-secondary)" }} />
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Executions tab */}
      {listTab === "executions" && (
        <div className="wf-exec-list">
          {allExecutions.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20" style={{ color: "var(--text-secondary)" }}>
              <Play size={40} style={{ marginBottom: 12, opacity: 0.3 }} />
              <p style={{ fontWeight: 500, marginBottom: 4 }}>No executions yet</p>
              <p style={{ fontSize: "12.5px" }}>Run a workflow to see execution history.</p>
            </div>
          ) : (
            allExecutions.map((ex) => {
              const wf = workflows.find((w) => w.id === ex.workflow_id);
              return (
                <div
                  key={ex.id}
                  className="wf-exec-row"
                  onClick={() => openBuilder(ex.workflow_id, ex.id)}
                >
                  <span className={`wf-exec-status ${ex.status}`}>
                    {ex.status === "running" && <span className="wf-pulse" />}
                    {ex.status.replace(/_/g, " ")}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 500 }}>{wf?.title || "Unknown"}</div>
                    <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                      at <code style={{ fontSize: 11, padding: "1px 4px", background: "var(--bg-overlay)", borderRadius: 3 }}>{ex.current_node_id || "—"}</code>
                      {" · "}started {formatRelativeTime(ex.started_at)}
                      {ex.failure_reason ? ` · ${ex.failure_reason}` : ""}
                    </div>
                  </div>
                  <ChevronRight size={14} style={{ color: "var(--text-secondary)" }} />
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════
   WORKFLOW BUILDER
   ══════════════════════════════════════════════════════════════════════ */

interface BuilderProps {
  workspaceId: string;
  workflowId: string;
  executionId: string | null;
  onBack: () => void;
  onExecute: () => void;
}

function WorkflowBuilder({ workspaceId, workflowId, executionId, onBack, onExecute }: BuilderProps) {
  const [wf, setWf] = useState<WorkflowItem | null>(null);
  const [nodes, setNodes] = useState<WfNode[]>([]);
  const [transitions, setTransitions] = useState<WfTransition[]>([]);
  const [startId, setStartId] = useState("");
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  // Execution inspector state
  const [execution, setExecution] = useState<WorkflowExecution | null>(null);
  const [logs, setLogs] = useState<ExecutionLog[]>([]);

  // Pan state
  const [pan, setPan] = useState({ x: 40, y: 40 });
  const dragRef = useRef({ dragging: false, startX: 0, startY: 0, panX: 0, panY: 0 });

  // Node drag state
  const nodeDragRef = useRef<{
    dragging: boolean;
    nodeId: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  // Drop from palette state
  const [dropIndicator, setDropIndicator] = useState<{ x: number; y: number } | null>(null);
  const paletteDragRef = useRef<{ type: string } | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  const inspectorMode = !!executionId;

  // Load workflow
  useEffect(() => {
    api
      .get<WorkflowItem>(`/api/v1/workspaces/${workspaceId}/workflows/${workflowId}`)
      .then((data) => {
        setWf(data);
        const def = data.definition as WorkflowDefinition | null;
        if (def) {
          setNodes(def.nodes || []);
          setTransitions(def.transitions || []);
          setStartId(def.start || (def.nodes?.[0]?.id ?? ""));
        }
      })
      .catch(() => toast.error("Failed to load workflow"));
  }, [workspaceId, workflowId]);

  // Load execution + logs
  useEffect(() => {
    if (!executionId) return;
    api
      .get<WorkflowExecution>(
        `/api/v1/workspaces/${workspaceId}/workflows/${workflowId}/executions/${executionId}`
      )
      .then(setExecution)
      .catch(() => {});
    api
      .get<ExecutionLog[]>(
        `/api/v1/workspaces/${workspaceId}/workflows/${workflowId}/executions/${executionId}/logs`
      )
      .then(setLogs)
      .catch(() => setLogs([]));
  }, [workspaceId, workflowId, executionId]);

  // Poll running execution
  useEffect(() => {
    if (!executionId || !execution || (execution.status !== "running" && execution.status !== "waiting_for_input")) return;
    const interval = setInterval(() => {
      api
        .get<WorkflowExecution>(
          `/api/v1/workspaces/${workspaceId}/workflows/${workflowId}/executions/${executionId}`
        )
        .then(setExecution)
        .catch(() => {});
      api
        .get<ExecutionLog[]>(
          `/api/v1/workspaces/${workspaceId}/workflows/${workflowId}/executions/${executionId}/logs`
        )
        .then(setLogs)
        .catch(() => {});
    }, 2000);
    return () => clearInterval(interval);
  }, [workspaceId, workflowId, executionId, execution?.status]);

  // Compute execution highlights
  const completedNodes = useMemo(() => {
    if (!inspectorMode) return new Set<string>();
    return new Set(
      logs
        .filter((l) => l.event_type === "node_exited" || l.event_type === "ai_node_completed" || l.event_type === "transition_taken")
        .map((l) => l.node_id)
    );
  }, [inspectorMode, logs]);

  const currentNodeId = execution?.current_node_id;
  const failedNodes = useMemo(() => {
    if (!inspectorMode || execution?.status !== "failed") return new Set<string>();
    return new Set(currentNodeId ? [currentNodeId] : []);
  }, [inspectorMode, execution?.status, currentNodeId]);

  /* ── Canvas pan handlers ── */
  const onCanvasMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest(".wfb-node")) return;
    dragRef.current = { dragging: true, startX: e.clientX, startY: e.clientY, panX: pan.x, panY: pan.y };
  };
  const onCanvasMouseMove = (e: React.MouseEvent) => {
    // Handle palette drop indicator
    if (paletteDragRef.current && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left - pan.x;
      const y = e.clientY - rect.top - pan.y;
      const snappedX = Math.round(x / 24) * 24;
      const snappedY = Math.round(y / 24) * 24;
      setDropIndicator({ x: snappedX, y: snappedY });
      return;
    }

    // Handle node dragging
    if (nodeDragRef.current?.dragging) {
      const nd = nodeDragRef.current;
      const dx = e.clientX - nd.startX;
      const dy = e.clientY - nd.startY;
      const newX = Math.round((nd.origX + dx) / 24) * 24;
      const newY = Math.round((nd.origY + dy) / 24) * 24;
      setNodes((prev) =>
        prev.map((n) => (n.id === nd.nodeId ? { ...n, x: Math.max(0, newX), y: Math.max(0, newY) } : n))
      );
      return;
    }

    // Handle canvas panning
    if (!dragRef.current.dragging) return;
    setPan({
      x: dragRef.current.panX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.panY + (e.clientY - dragRef.current.startY),
    });
  };
  const onCanvasMouseUp = () => {
    if (nodeDragRef.current?.dragging) {
      const nd = nodeDragRef.current;
      const node = nodes.find((n) => n.id === nd.nodeId);
      nodeDragRef.current = null;
      if (node && node.type !== "trigger" && node.x <= 0 && node.y <= 0) {
        setNodes((prev) => prev.filter((n) => n.id !== node.id));
        setTransitions((prev) =>
          prev.filter((t) => t.from !== node.id && t.to !== node.id)
        );
        if (selectedNode === node.id) setSelectedNode(null);
        toast("Node discarded");
      }
      setDirty(true);
    }
    dragRef.current.dragging = false;

    if (paletteDragRef.current && dropIndicator) {
      addNodeFromPalette(paletteDragRef.current.type, dropIndicator.x, dropIndicator.y);
      paletteDragRef.current = null;
      setDropIndicator(null);
    }
  };

  /* ── Node drag on canvas ── */
  const onNodeMouseDown = (e: React.MouseEvent, nodeId: string) => {
    if (inspectorMode) return;
    e.stopPropagation();
    const node = nodes.find((n) => n.id === nodeId);
    if (!node) return;
    nodeDragRef.current = {
      dragging: true,
      nodeId,
      startX: e.clientX,
      startY: e.clientY,
      origX: node.x,
      origY: node.y,
    };
    setSelectedNode(nodeId);
  };

  /* ── Add node from palette drop ── */
  const addNodeFromPalette = (type: string, x: number, y: number) => {
    const id = `n-${type}-${Date.now()}`;
    const label = type.replace(/_/g, " ");
    const newNode: WfNode = { id, type, label, x, y };
    setNodes((prev) => [...prev, newNode]);
    setSelectedNode(id);
    setDirty(true);
  };

  /* ── Delete selected node ── */
  const deleteSelectedNode = () => {
    if (!selectedNode || inspectorMode) return;
    const node = nodes.find((n) => n.id === selectedNode);
    if (!node || node.type === "trigger") return;
    setNodes((prev) => prev.filter((n) => n.id !== selectedNode));
    setTransitions((prev) =>
      prev.filter((t) => t.from !== selectedNode && t.to !== selectedNode)
    );
    setSelectedNode(null);
    setDirty(true);
  };

  /* ── Connection creation ── */
  const [connecting, setConnecting] = useState<string | null>(null);

  /* ── Keyboard shortcuts ── */
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (connecting) setConnecting(null);
        else setSelectedNode(null);
        return;
      }
      if (inspectorMode) return;
      if ((e.ctrlKey || e.metaKey) && e.key === "c" && selectedNode) {
        const node = nodes.find((n) => n.id === selectedNode);
        if (node) {
          localStorage.setItem("wfb-clipboard", JSON.stringify(node));
          toast("Node copied");
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "v") {
        try {
          const raw = localStorage.getItem("wfb-clipboard");
          if (!raw) return;
          const src = JSON.parse(raw) as WfNode;
          const id = `n-${src.type}-${Date.now()}`;
          const pasted: WfNode = { ...src, id, x: src.x + 48, y: src.y + 48 };
          setNodes((prev) => [...prev, pasted]);
          setSelectedNode(id);
          setDirty(true);
          toast("Node pasted");
        } catch { /* invalid clipboard */ }
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        if (document.activeElement?.tagName === "INPUT" || document.activeElement?.tagName === "TEXTAREA") return;
        if (!selectedNode) return;
        const node = nodes.find((n) => n.id === selectedNode);
        if (!node || node.type === "trigger") return;
        setNodes((prev) => prev.filter((n) => n.id !== selectedNode));
        setTransitions((prev) => prev.filter((t) => t.from !== selectedNode && t.to !== selectedNode));
        setSelectedNode(null);
        setDirty(true);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [selectedNode, nodes, inspectorMode, connecting]);

  const startConnection = (nodeId: string) => {
    if (inspectorMode) return;
    setConnecting(nodeId);
  };

  const finishConnection = (targetId: string) => {
    if (!connecting || connecting === targetId || inspectorMode) return;
    const exists = transitions.some(
      (t) => t.from === connecting && t.to === targetId
    );
    if (!exists) {
      setTransitions((prev) => [...prev, { from: connecting, to: targetId }]);
      setDirty(true);
    }
    setConnecting(null);
  };

  /* ── Save ── */
  const save = async () => {
    if (!wf) return;
    setSaving(true);
    try {
      const def: WorkflowDefinition = { start: startId, nodes, transitions };
      await api.put(`/api/v1/workspaces/${workspaceId}/workflows/${wf.id}`, {
        definition: def,
      });
      toast.success(`Saved · v${wf.version + 1}`);
      setDirty(false);
      setWf((prev) => (prev ? { ...prev, version: prev.version + 1 } : prev));
    } catch {
      toast.error("Failed to save workflow");
    } finally {
      setSaving(false);
    }
  };

  /* ── Update selected node ── */
  const updateSelectedNode = (updates: Partial<WfNode>) => {
    if (!selectedNode) return;
    setNodes((prev) =>
      prev.map((n) => (n.id === selectedNode ? { ...n, ...updates } : n))
    );
    setDirty(true);
  };

  /* ── Delete a transition ── */
  const deleteTransition = (from: string, to: string) => {
    setTransitions((prev) => prev.filter((t) => !(t.from === from && t.to === to)));
    setDirty(true);
  };

  /* ── SVG edge path ── */
  const edgePath = (from: WfNode, to: WfNode) => {
    const x1 = from.x + 160;
    const y1 = from.y + 22;
    const x2 = to.x;
    const y2 = to.y + 22;
    const mid = (x1 + x2) / 2;
    return `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`;
  };

  const nodeMap = useMemo(() => {
    const m = new Map<string, WfNode>();
    nodes.forEach((n) => m.set(n.id, n));
    return m;
  }, [nodes]);

  const selectedNodeData = selectedNode ? nodeMap.get(selectedNode) : null;

  if (!wf) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="wfb-shell">
      {/* Header */}
      <div className="wfb-head">
        <button className="tb-btn icon" onClick={onBack}>
          <ChevronLeft size={14} />
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 17, fontWeight: 600 }}>{wf.title}</div>
          <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
            {inspectorMode
              ? `Execution · ${execution?.status || "loading"} · started ${execution ? formatRelativeTime(execution.started_at) : "..."}`
              : `v${wf.version} · ${wf.trigger_type} trigger`}
          </div>
        </div>
        {!inspectorMode && (
          <>
            {dirty && (
              <button className="tb-btn primary" style={{ gap: 6 }} onClick={save} disabled={saving}>
                <Save size={13} />
                {saving ? "Saving..." : "Save"}
              </button>
            )}
            <button
              className="tb-btn primary"
              style={{ gap: 6 }}
              onClick={async () => {
                if (dirty) await save();
                onExecute();
              }}
            >
              <Play size={13} /> Run
            </button>
          </>
        )}
      </div>

      {/* Body */}
      <div className="wfb-body">
        {/* Palette (only in edit mode) */}
        {!inspectorMode && (
          <div className="wfb-palette">
            {PALETTE_CATEGORIES.map((cat) => (
              <div key={cat.title}>
                <div className="wfb-palette-title">{cat.title}</div>
                {cat.types.map((type) => (
                  <div
                    key={type}
                    className="wfb-palette-item"
                    style={{ "--node-color": nodeColor(type) } as React.CSSProperties}
                    draggable
                    onDragStart={(e) => {
                      paletteDragRef.current = { type };
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    onDragEnd={() => {
                      paletteDragRef.current = null;
                      setDropIndicator(null);
                    }}
                  >
                    <NodeIcon type={type} size={11} />
                    <span>{type.replace(/_/g, " ")}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

        {/* Canvas */}
        <div
          ref={canvasRef}
          className="wfb-canvas"
          onMouseDown={onCanvasMouseDown}
          onMouseMove={onCanvasMouseMove}
          onMouseUp={onCanvasMouseUp}
          onMouseLeave={onCanvasMouseUp}
          onDragOver={(e) => {
            e.preventDefault();
            if (paletteDragRef.current && canvasRef.current) {
              const rect = canvasRef.current.getBoundingClientRect();
              const x = e.clientX - rect.left - pan.x;
              const y = e.clientY - rect.top - pan.y;
              const snappedX = Math.round(x / 24) * 24;
              const snappedY = Math.round(y / 24) * 24;
              setDropIndicator({ x: snappedX, y: snappedY });
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (paletteDragRef.current && canvasRef.current) {
              const rect = canvasRef.current.getBoundingClientRect();
              const x = e.clientX - rect.left - pan.x;
              const y = e.clientY - rect.top - pan.y;
              const snappedX = Math.round(x / 24) * 24;
              const snappedY = Math.round(y / 24) * 24;
              addNodeFromPalette(paletteDragRef.current.type, snappedX, snappedY);
              paletteDragRef.current = null;
              setDropIndicator(null);
            }
          }}
          onClick={(e) => {
            if (connecting) { setConnecting(null); return; }
            if (!(e.target as HTMLElement).closest(".wfb-node")) {
              setSelectedNode(null);
            }
          }}
        >
          <div className="wfb-canvas-inner" style={{ transform: `translate(${pan.x}px, ${pan.y}px)` }}>
            {/* SVG edges */}
            <svg className="wfb-edges" width="3000" height="2000">
              <defs>
                <marker id="wfb-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--border-interactive)" />
                </marker>
                <marker id="wfb-arr-active" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--success)" />
                </marker>
              </defs>
              {transitions.map((t, i) => {
                const from = nodeMap.get(t.from);
                const to = nodeMap.get(t.to);
                if (!from || !to) return null;
                const taken = inspectorMode && logs.some(
                  (l) => l.event_type === "transition_taken" && l.node_id === t.from
                );
                const x1 = from.x + 160;
                const y1 = from.y + 22;
                const x2 = to.x;
                const y2 = to.y + 22;
                const mid = (x1 + x2) / 2;
                return (
                  <g key={i}>
                    <path
                      d={edgePath(from, to)}
                      fill="none"
                      stroke={taken ? "var(--success)" : "var(--border-interactive)"}
                      strokeWidth={taken ? 2.5 : 1.5}
                      markerEnd={taken ? "url(#wfb-arr-active)" : "url(#wfb-arr)"}
                    />
                    {t.label && (
                      <text
                        x={mid}
                        y={(y1 + y2) / 2 - 6}
                        textAnchor="middle"
                        fontSize="11"
                        fill="var(--text-secondary)"
                      >
                        {t.label}
                      </text>
                    )}
                    {/* Clickable delete zone for edge (edit mode only) */}
                    {!inspectorMode && (
                      <path
                        d={edgePath(from, to)}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={12}
                        style={{ cursor: "pointer" }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          deleteTransition(t.from, t.to);
                        }}
                      />
                    )}
                  </g>
                );
              })}
            </svg>

            {/* Drop indicator */}
            {dropIndicator && (
              <div
                className="wfb-drop-indicator"
                style={{ left: dropIndicator.x, top: dropIndicator.y }}
              />
            )}

            {/* Nodes */}
            {nodes.map((n) => {
              const isCurrent = currentNodeId === n.id;
              const isDone = completedNodes.has(n.id);
              const isFailed = failedNodes.has(n.id);
              const isSelected = selectedNode === n.id;
              const isConnecting = connecting === n.id;
              return (
                <div
                  key={n.id}
                  className={`wfb-node ${isCurrent ? "current" : ""} ${isDone ? "done" : ""} ${isFailed ? "failed" : ""} ${isSelected ? "selected" : ""}`}
                  style={{
                    left: n.x,
                    top: n.y,
                    "--node-color": nodeColor(n.type),
                    outline: isConnecting ? "2px solid var(--accent)" : undefined,
                  } as React.CSSProperties}
                  onMouseDown={(e) => onNodeMouseDown(e, n.id)}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (connecting) {
                      finishConnection(n.id);
                    } else {
                      setSelectedNode(n.id);
                    }
                  }}
                >
                  <div className="wfb-node-icon">
                    <NodeIcon type={n.type} size={12} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {n.label}
                    </div>
                    {n.subLabel && (
                      <div style={{ fontSize: 10.5, color: "var(--text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {n.subLabel}
                      </div>
                    )}
                  </div>
                  {isCurrent && <span className="wf-pulse" />}
                  {isDone && <CheckCircle2 size={12} style={{ color: "var(--success)", flexShrink: 0 }} />}
                  {isFailed && <AlertCircle size={12} style={{ color: "var(--destructive)", flexShrink: 0 }} />}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Panel: Inspector logs OR Node properties */}
        {inspectorMode ? (
          <div className="wfb-logs">
            <div className="wfb-logs-title">EXECUTION LOG</div>
            {logs.length === 0 ? (
              <div style={{ padding: "24px 0", textAlign: "center", color: "var(--text-tertiary)", fontSize: 13 }}>
                {execution?.status === "running" ? (
                  <>
                    <Loader2 size={16} className="spin" style={{ margin: "0 auto 8px", display: "block" }} />
                    Running...
                  </>
                ) : (
                  "No logs yet"
                )}
              </div>
            ) : (
              logs.map((l) => (
                <div key={l.id} className="wfb-log-row">
                  <span className={`wfb-log-bullet ${l.event_type}`}>•</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, color: "var(--text-primary)" }}>
                      {l.event_data?.message || l.event_type}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                      {l.event_type.replace(/_/g, " ")} · {l.node_id} · {formatRelativeTime(l.occurred_at)}
                    </div>
                  </div>
                </div>
              ))
            )}
            {execution?.status === "waiting_for_input" && (
              <div className="wfb-waiting">
                <div style={{ fontSize: 11, color: "var(--accent)", textTransform: "uppercase", fontWeight: 600, marginBottom: 8 }}>
                  Awaiting your decision
                </div>
                <div style={{ fontSize: 13, marginBottom: 12 }}>
                  Approval node: <strong>{nodes.find((n) => n.id === currentNodeId)?.label || currentNodeId}</strong>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button className="tb-btn primary" style={{ flex: 1, justifyContent: "center" }}>
                    Approve
                  </button>
                  <button
                    className="tb-btn"
                    style={{
                      flex: 1,
                      justifyContent: "center",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    Reject
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : selectedNodeData ? (
          <div className="wfb-logs" style={{ width: 280, flex: "0 0 280px" }}>
            <div className="wfb-logs-title">NODE PROPERTIES</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, color: "var(--text-secondary)", display: "block", marginBottom: 4 }}>
                  Label
                </label>
                <input
                  className="auth-input"
                  value={selectedNodeData.label}
                  onChange={(e) => updateSelectedNode({ label: e.target.value })}
                  style={{ fontSize: 12.5 }}
                />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, color: "var(--text-secondary)", display: "block", marginBottom: 4 }}>
                  Sub-label
                </label>
                <input
                  className="auth-input"
                  value={selectedNodeData.subLabel || ""}
                  onChange={(e) => updateSelectedNode({ subLabel: e.target.value })}
                  placeholder="Optional description"
                  style={{ fontSize: 12.5 }}
                />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, color: "var(--text-secondary)", display: "block", marginBottom: 4 }}>
                  Type
                </label>
                <div
                  style={{
                    fontSize: 12,
                    padding: "6px 10px",
                    background: "var(--bg-overlay)",
                    borderRadius: "var(--r-sm)",
                    color: nodeColor(selectedNodeData.type),
                    fontWeight: 500,
                    textTransform: "capitalize",
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <NodeIcon type={selectedNodeData.type} size={12} />
                  {selectedNodeData.type.replace(/_/g, " ")}
                </div>
              </div>

              {/* AI prompt config */}
              {(selectedNodeData.type === "summarize" ||
                selectedNodeData.type === "classify" ||
                selectedNodeData.type === "extract_tasks" ||
                selectedNodeData.type === "semantic_retrieval" ||
                selectedNodeData.type === "ai_process") && (
                <div>
                  <label style={{ fontSize: 11, fontWeight: 600, color: "var(--text-secondary)", display: "block", marginBottom: 4 }}>
                    AI Prompt
                  </label>
                  <textarea
                    className="auth-input"
                    rows={3}
                    value={selectedNodeData.config?.prompt || ""}
                    onChange={(e) =>
                      updateSelectedNode({
                        config: { ...selectedNodeData.config, prompt: e.target.value },
                      })
                    }
                    placeholder="Enter AI prompt..."
                    style={{ fontSize: 12, fontFamily: "inherit", resize: "vertical" }}
                  />
                </div>
              )}

              {/* Transitions from this node */}
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, color: "var(--text-secondary)", display: "block", marginBottom: 4 }}>
                  Connections from this node
                </label>
                {transitions
                  .filter((t) => t.from === selectedNode)
                  .map((t, i) => {
                    const target = nodeMap.get(t.to);
                    return (
                      <div
                        key={i}
                        className="flex items-center gap-2"
                        style={{
                          padding: "4px 8px",
                          background: "var(--bg-overlay)",
                          borderRadius: "var(--r-sm)",
                          marginBottom: 4,
                          fontSize: 12,
                        }}
                      >
                        <span style={{ flex: 1 }}>→ {target?.label || t.to}</span>
                        <input
                          style={{
                            width: 60,
                            padding: "2px 4px",
                            fontSize: 11,
                            background: "var(--bg-base)",
                            border: "1px solid var(--border-subtle)",
                            borderRadius: 3,
                            color: "var(--text-primary)",
                            outline: "none",
                          }}
                          value={t.label || ""}
                          onChange={(e) => {
                            setTransitions((prev) =>
                              prev.map((tr) =>
                                tr.from === t.from && tr.to === t.to
                                  ? { ...tr, label: e.target.value }
                                  : tr
                              )
                            );
                            setDirty(true);
                          }}
                          placeholder="label"
                        />
                        <button
                          className="tb-btn icon"
                          style={{ padding: 2 }}
                          onClick={() => deleteTransition(t.from, t.to)}
                        >
                          <X size={10} />
                        </button>
                      </div>
                    );
                  })}
                <button
                  className="tb-btn"
                  style={{ fontSize: 11, marginTop: 4, gap: 4 }}
                  onClick={() => startConnection(selectedNode!)}
                >
                  <Plus size={10} /> Add connection
                </button>
              </div>

              {/* Delete node */}
              {selectedNodeData.type !== "trigger" && (
                <button
                  className="tb-btn"
                  style={{
                    color: "var(--destructive)",
                    border: "1px solid hsla(0, 65%, 55%, 0.3)",
                    gap: 6,
                    marginTop: 8,
                    justifyContent: "center",
                  }}
                  onClick={deleteSelectedNode}
                >
                  <Trash2 size={12} /> Delete node
                </button>
              )}
            </div>
          </div>
        ) : null}
      </div>

      {/* Connection mode indicator */}
      {connecting && (
        <div
          style={{
            position: "fixed",
            bottom: 20,
            left: "50%",
            transform: "translateX(-50%)",
            background: "var(--accent)",
            color: "white",
            padding: "8px 16px",
            borderRadius: "var(--r-md)",
            fontSize: 13,
            fontWeight: 500,
            zIndex: 50,
            boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
          }}
        >
          Click a node to connect to · Press Esc to cancel
        </div>
      )}
    </div>
  );
}
