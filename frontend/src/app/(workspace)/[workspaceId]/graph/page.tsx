"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useParams } from "next/navigation";
import {
  Share2,
  FileText,
  CheckSquare,
  Scale,
  Workflow,
  X,
  Users,
  StickyNote,
  File,
  RefreshCw,
  Plus,
  Trash2,
} from "lucide-react";
import { api } from "@/lib/api";
import { toast } from "sonner";

interface GraphNode {
  id: string;
  entity_type: string;
  entity_id: string;
  label: string;
  created_at: string;
}

interface GraphEdge {
  id: string;
  source_node_id: string;
  target_node_id: string;
  edge_type: string;
  origin: string;
  confidence: number | null;
}

interface LayoutNode extends GraphNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

const entityColors: Record<string, string> = {
  page: "hsl(250 80% 65%)",
  task: "hsl(38 85% 58%)",
  workflow: "hsl(142 50% 55%)",
  decision: "hsl(0 65% 60%)",
  meeting: "hsl(180 50% 55%)",
  whiteboard: "hsl(280 60% 65%)",
  user: "hsl(310 50% 65%)",
  file: "hsl(220 10% 60%)",
  concept: "hsl(200 60% 55%)",
};

const entityLabels: Record<string, string> = {
  page: "Pages",
  task: "Tasks",
  workflow: "Workflows",
  decision: "Decisions",
  meeting: "Meetings",
  whiteboard: "Whiteboards",
  user: "Members",
  file: "Files",
  concept: "Concepts",
};

const entityIcons: Record<string, React.ComponentType<{ size?: number }>> = {
  page: FileText,
  task: CheckSquare,
  workflow: Workflow,
  decision: Scale,
  user: Users,
  whiteboard: StickyNote,
  file: File,
};

const NODE_TYPE_OPTIONS = [
  { value: "concept", label: "Concept" },
  { value: "file", label: "File" },
  { value: "meeting", label: "Meeting" },
];

const NODE_RADIUS = 14;
const NODE_RADIUS_SELECTED = 18;
const GLOW_RADIUS = 28;
const GLOW_RADIUS_DEFAULT = 22;
const EDGE_WIDTH = 2.5;
const EDGE_WIDTH_HIGHLIGHTED = 4;

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  }
  return h;
}

function simpleForceLayout(
  nodes: GraphNode[],
  edges: GraphEdge[],
  width: number,
  height: number,
): LayoutNode[] {
  const cx = width / 2;
  const cy = height / 2;
  const layoutNodes: LayoutNode[] = nodes.map((n, i) => {
    const angle = (i / Math.max(nodes.length, 1)) * Math.PI * 2;
    const r = Math.min(width, height) * 0.3;
    const jitter = hashStr(n.id);
    const jx = ((jitter & 0xff) / 255 - 0.5) * 40;
    const jy = (((jitter >> 8) & 0xff) / 255 - 0.5) * 40;
    return {
      ...n,
      x: cx + Math.cos(angle) * r + jx,
      y: cy + Math.sin(angle) * r + jy,
      vx: 0,
      vy: 0,
    };
  });

  const nodeMap = new Map(layoutNodes.map((n) => [n.id, n]));

  for (let iter = 0; iter < 80; iter++) {
    for (let i = 0; i < layoutNodes.length; i++) {
      for (let j = i + 1; j < layoutNodes.length; j++) {
        const a = layoutNodes[i];
        const b = layoutNodes[j];
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const force = 3000 / (dist * dist);
        dx = (dx / dist) * force;
        dy = (dy / dist) * force;
        a.vx += dx;
        a.vy += dy;
        b.vx -= dx;
        b.vy -= dy;
      }
    }

    for (const e of edges) {
      const src = nodeMap.get(e.source_node_id);
      const tgt = nodeMap.get(e.target_node_id);
      if (!src || !tgt) continue;
      let dx = tgt.x - src.x;
      let dy = tgt.y - src.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const force = (dist - 150) * 0.008;
      dx = (dx / dist) * force;
      dy = (dy / dist) * force;
      src.vx += dx;
      src.vy += dy;
      tgt.vx -= dx;
      tgt.vy -= dy;
    }

    for (const n of layoutNodes) {
      n.vx += (cx - n.x) * 0.002;
      n.vy += (cy - n.y) * 0.002;
    }

    const damping = 0.6;
    for (const n of layoutNodes) {
      n.x += n.vx * damping;
      n.y += n.vy * damping;
      n.vx *= 0.5;
      n.vy *= 0.5;
      n.x = Math.max(40, Math.min(width - 40, n.x));
      n.y = Math.max(40, Math.min(height - 40, n.y));
    }
  }

  return layoutNodes;
}

function hitTestNode(layoutNodes: LayoutNode[], x: number, y: number): LayoutNode | null {
  for (let i = layoutNodes.length - 1; i >= 0; i--) {
    const n = layoutNodes[i];
    const dx = n.x - x;
    const dy = n.y - y;
    if (dx * dx + dy * dy <= (NODE_RADIUS + 6) * (NODE_RADIUS + 6)) {
      return n;
    }
  }
  return null;
}

export default function GraphPage() {
  const params = useParams();
  const workspaceId = params.workspaceId as string;
  const [nodes, setNodes] = useState<GraphNode[]>([]);
  const [edges, setEdges] = useState<GraphEdge[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [filterTypes, setFilterTypes] = useState<Set<string>>(new Set());
  const [minConfidence, setMinConfidence] = useState(0);
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ w: 800, h: 500 });
  const [syncing, setSyncing] = useState(false);
  const [showAddNode, setShowAddNode] = useState(false);
  const [newNodeLabel, setNewNodeLabel] = useState("");
  const [newNodeType, setNewNodeType] = useState("concept");

  // Drag-to-connect state
  const dragRef = useRef<{
    sourceId: string;
    sourceX: number;
    sourceY: number;
    mouseX: number;
    mouseY: number;
    dragging: boolean;
  } | null>(null);
  const [dragLine, setDragLine] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);

  const loadGraph = useCallback(() => {
    api
      .get<{ nodes: GraphNode[]; edges: GraphEdge[] }>(
        `/api/v1/workspaces/${workspaceId}/graph`,
      )
      .then((data) => {
        setNodes(data.nodes || []);
        setEdges(data.edges || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [workspaceId]);

  // Auto-sync preset categories on mount, then load
  const hasSynced = useRef(false);
  useEffect(() => {
    if (hasSynced.current) return;
    hasSynced.current = true;
    api.post(`/api/v1/workspaces/${workspaceId}/graph/sync`).catch(() => {}).finally(loadGraph);
  }, [workspaceId, loadGraph]);

  const syncGraph = async () => {
    setSyncing(true);
    try {
      const res = await api.post<{ nodes_created: number; edges_created: number }>(
        `/api/v1/workspaces/${workspaceId}/graph/sync`,
      );
      toast.success(`Synced: ${res.nodes_created} nodes, ${res.edges_created} edges created`);
      loadGraph();
    } catch {
      toast.error("Failed to sync graph");
    } finally {
      setSyncing(false);
    }
  };

  const addNode = async () => {
    if (!newNodeLabel.trim()) return;
    try {
      await api.post(`/api/v1/workspaces/${workspaceId}/graph/nodes`, {
        label: newNodeLabel.trim(),
        entity_type: newNodeType,
      });
      setNewNodeLabel("");
      setNewNodeType("concept");
      setShowAddNode(false);
      loadGraph();
    } catch {
      toast.error("Failed to create node");
    }
  };

  const deleteNode = async (nodeId: string) => {
    try {
      await api.delete(`/api/v1/workspaces/${workspaceId}/graph/nodes/${nodeId}`);
      setSelectedNode(null);
      loadGraph();
    } catch {
      toast.error("Failed to delete node");
    }
  };

  const createEdge = async (sourceId: string, targetId: string) => {
    try {
      await api.post(`/api/v1/workspaces/${workspaceId}/graph/edges`, {
        source_node_id: sourceId,
        target_node_id: targetId,
        edge_type: "related",
        origin: "explicit",
      });
      toast.success("Connection created");
      loadGraph();
    } catch {
      toast.error("Failed to create connection");
    }
  };

  const deleteEdge = async (edgeId: string) => {
    try {
      await api.delete(`/api/v1/workspaces/${workspaceId}/graph/edges/${edgeId}`);
      loadGraph();
    } catch {
      toast.error("Failed to delete connection");
    }
  };

  const toggleOrCreateEdge = async (sourceId: string, targetId: string) => {
    const existingEdge = edges.find(
      (e) =>
        (e.source_node_id === sourceId && e.target_node_id === targetId) ||
        (e.source_node_id === targetId && e.target_node_id === sourceId),
    );
    if (existingEdge) {
      await deleteEdge(existingEdge.id);
      toast.success("Connection removed");
    } else {
      await createEdge(sourceId, targetId);
    }
  };

  // SVG coordinate helpers
  const getSvgPoint = (e: React.MouseEvent | MouseEvent): { x: number; y: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handleMouseDown = (e: React.MouseEvent, nodeId: string, nx: number, ny: number) => {
    e.stopPropagation();
    e.preventDefault();
    const pt = getSvgPoint(e);
    dragRef.current = {
      sourceId: nodeId,
      sourceX: nx,
      sourceY: ny,
      mouseX: pt.x,
      mouseY: pt.y,
      dragging: false,
    };
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!dragRef.current) return;
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      const dx = mx - dragRef.current.mouseX;
      const dy = my - dragRef.current.mouseY;
      if (!dragRef.current.dragging && dx * dx + dy * dy > 25) {
        dragRef.current.dragging = true;
      }

      if (dragRef.current.dragging) {
        setDragLine({
          x1: dragRef.current.sourceX,
          y1: dragRef.current.sourceY,
          x2: mx,
          y2: my,
        });
      }
    };

    const handleMouseUp = (e: MouseEvent) => {
      if (!dragRef.current) return;
      const wasDragging = dragRef.current.dragging;
      const sourceId = dragRef.current.sourceId;
      dragRef.current = null;
      setDragLine(null);

      if (wasDragging) {
        const pt = getSvgPoint(e as unknown as React.MouseEvent);
        const target = hitTestNode(layoutNodesRef.current, pt.x, pt.y);
        if (target && target.id !== sourceId) {
          toggleOrCreateEdge(sourceId, target.id);
        }
      } else {
        setSelectedNode((prev) => (prev === sourceId ? null : sourceId));
      }
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [edges, workspaceId]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      const rect = entries[0].contentRect;
      setDimensions({ w: rect.width, h: Math.max(rect.height, 400) });
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const entityTypes = [...new Set(nodes.map((n) => n.entity_type))];

  const toggleFilterType = (t: string) => {
    setFilterTypes((prev) => {
      const next = new Set(prev);
      if (next.has(t)) {
        next.delete(t);
      } else {
        next.add(t);
      }
      return next;
    });
  };

  const isFilterAll = filterTypes.size === 0;
  const filteredNodes = isFilterAll
    ? nodes
    : nodes.filter((n) => filterTypes.has(n.entity_type));
  const filteredNodeIds = new Set(filteredNodes.map((n) => n.id));
  const filteredEdges = edges.filter(
    (e) =>
      filteredNodeIds.has(e.source_node_id) &&
      filteredNodeIds.has(e.target_node_id) &&
      (e.confidence === null || e.confidence >= minConfidence / 100),
  );

  const nodeKey = filteredNodes.map((n) => n.id).join(",");
  const edgeKey = filteredEdges.map((e) => e.id).join(",");
  const layoutNodes = useMemo(
    () => simpleForceLayout(filteredNodes, filteredEdges, dimensions.w, dimensions.h),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nodeKey, edgeKey, dimensions.w, dimensions.h],
  );
  const layoutNodesRef = useRef(layoutNodes);
  layoutNodesRef.current = layoutNodes;
  const nodeMap = useMemo(() => new Map(layoutNodes.map((n) => [n.id, n])), [layoutNodes]);

  const selectedData = selectedNode ? nodeMap.get(selectedNode) : null;
  const selectedEdges = selectedNode
    ? filteredEdges.filter(
        (e) => e.source_node_id === selectedNode || e.target_node_id === selectedNode,
      )
    : [];

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="flex flex-col" style={{ height: "100%", padding: "24px 24px 0" }}>
      {/* Header */}
      <div className="flex items-center justify-between" style={{ marginBottom: 16, flexShrink: 0 }}>
        <div>
          <h1 className="font-heading" style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em" }}>
            Memory Graph
          </h1>
          <p style={{ fontSize: "13px", color: "var(--text-secondary)", marginTop: 2 }}>
            {nodes.length} entities, {edges.length} connections
            <span style={{ marginLeft: 8, fontSize: 11, color: "var(--text-tertiary)" }}>
              Drag between nodes to connect / disconnect
            </span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          {showAddNode ? (
            <div className="flex items-center gap-1.5">
              <select
                className="auth-input"
                style={{ width: 110, padding: "4px 8px", fontSize: 12.5 }}
                value={newNodeType}
                onChange={(e) => setNewNodeType(e.target.value)}
              >
                {NODE_TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
              <input
                className="auth-input"
                style={{ width: 160, padding: "4px 8px", fontSize: 12.5 }}
                autoFocus
                value={newNodeLabel}
                onChange={(e) => setNewNodeLabel(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") addNode(); if (e.key === "Escape") setShowAddNode(false); }}
                placeholder="Node label..."
              />
              <button className="tb-btn primary" style={{ fontSize: 12, padding: "4px 10px" }} onClick={addNode}>
                Add
              </button>
              <button className="tb-btn icon" onClick={() => setShowAddNode(false)}>
                <X size={13} />
              </button>
            </div>
          ) : (
            <button className="tb-btn" onClick={() => setShowAddNode(true)} style={{ gap: 6, fontSize: 12.5 }}>
              <Plus size={13} />
              Add node
            </button>
          )}
          <button
            className="tb-btn primary"
            onClick={syncGraph}
            disabled={syncing}
            style={{ gap: 6, fontSize: 12.5 }}
          >
            <RefreshCw size={13} className={syncing ? "animate-spin" : ""} />
            {syncing ? "Syncing..." : "Sync workspace"}
          </button>
        </div>
      </div>

      {/* Filters — multi-select */}
      <div className="flex items-center gap-4" style={{ marginBottom: 14, flexShrink: 0, flexWrap: "wrap" }}>
        <div className="flex items-center gap-1.5">
          <span style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
            Type
          </span>
          <div className="flex gap-1">
            <button
              className="rounded px-2 py-0.5 text-[11px] font-medium"
              style={{
                background: isFilterAll ? "var(--accent-dim)" : "var(--bg-overlay)",
                color: isFilterAll ? "var(--accent)" : "var(--text-secondary)",
                border: `1px solid ${isFilterAll ? "var(--accent)" : "var(--border-subtle)"}`,
              }}
              onClick={() => setFilterTypes(new Set())}
            >
              All
            </button>
            {entityTypes.map((t) => {
              const active = filterTypes.has(t);
              return (
                <button
                  key={t}
                  className="flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium"
                  style={{
                    background: active ? `${entityColors[t] || "var(--accent)"}20` : "var(--bg-overlay)",
                    color: active ? (entityColors[t] || "var(--accent)") : "var(--text-secondary)",
                    border: `1px solid ${active ? (entityColors[t] || "var(--accent)") : "var(--border-subtle)"}`,
                  }}
                  onClick={() => toggleFilterType(t)}
                >
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      background: entityColors[t] || "var(--text-tertiary)",
                    }}
                  />
                  {entityLabels[t] || t}
                </button>
              );
            })}
          </div>
        </div>

        {edges.some((e) => e.confidence !== null) && (
          <div className="flex items-center gap-2">
            <span style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
              Confidence
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={minConfidence}
              onChange={(e) => setMinConfidence(Number(e.target.value))}
              style={{ width: 100, accentColor: "var(--accent)" }}
            />
            <span style={{ fontSize: "11.5px", color: "var(--text-secondary)", minWidth: 30 }}>
              {minConfidence}%
            </span>
          </div>
        )}

        {/* Legend */}
        <div className="flex items-center gap-2 ml-auto">
          {entityTypes.map((t) => (
            <div key={t} className="flex items-center gap-1" style={{ fontSize: "11px", color: "var(--text-secondary)" }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: entityColors[t] || "var(--text-tertiary)" }} />
              <span>{entityLabels[t] || t}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Graph canvas */}
      <div
        ref={containerRef}
        className="rounded-[var(--r-lg)] relative"
        style={{
          flex: 1,
          minHeight: 400,
          background: "var(--bg-surface)",
          border: "1px solid var(--border-subtle)",
          overflow: "hidden",
          marginBottom: 24,
        }}
      >
        {nodes.length === 0 ? (
          <div className="flex flex-col items-center justify-center" style={{ height: "100%", color: "var(--text-secondary)" }}>
            <Share2 size={40} style={{ marginBottom: 12, opacity: 0.3 }} />
            <p style={{ fontWeight: 500, marginBottom: 4 }}>No graph nodes yet</p>
            <p style={{ fontSize: "12.5px" }}>Click "Sync workspace" to import pages, tasks, members, and more.</p>
          </div>
        ) : (
          <svg
            ref={svgRef}
            width={dimensions.w}
            height={dimensions.h}
            style={{ display: "block", userSelect: "none" }}
            onMouseDown={() => setSelectedNode(null)}
          >
            {/* Invisible background rect to catch clicks on empty space */}
            <rect width={dimensions.w} height={dimensions.h} fill="transparent" />

            {/* Edges */}
            {filteredEdges.map((e) => {
              const src = nodeMap.get(e.source_node_id);
              const tgt = nodeMap.get(e.target_node_id);
              if (!src || !tgt) return null;
              const isHighlighted =
                selectedNode === e.source_node_id ||
                selectedNode === e.target_node_id;

              return (
                <line
                  key={e.id}
                  x1={src.x}
                  y1={src.y}
                  x2={tgt.x}
                  y2={tgt.y}
                  stroke={isHighlighted ? "var(--accent)" : "var(--text-tertiary)"}
                  strokeWidth={isHighlighted ? EDGE_WIDTH_HIGHLIGHTED : EDGE_WIDTH}
                  opacity={isHighlighted ? 0.85 : 0.5}
                  strokeLinecap="round"
                />
              );
            })}

            {/* Drag line preview */}
            {dragLine && (
              <line
                x1={dragLine.x1}
                y1={dragLine.y1}
                x2={dragLine.x2}
                y2={dragLine.y2}
                stroke="var(--accent)"
                strokeWidth={3}
                strokeDasharray="8 4"
                opacity={0.7}
                strokeLinecap="round"
                style={{ pointerEvents: "none" }}
              />
            )}

            {/* Nodes */}
            {layoutNodes.map((n) => {
              const color = entityColors[n.entity_type] || "var(--text-tertiary)";
              const isSelected = selectedNode === n.id;
              const isDragSource = dragRef.current?.sourceId === n.id && dragRef.current?.dragging;
              const isConnected = selectedEdges.some(
                (e) => e.source_node_id === n.id || e.target_node_id === n.id,
              );
              const dimmed = selectedNode && !isSelected && !isConnected;
              const r = isSelected ? NODE_RADIUS_SELECTED : NODE_RADIUS;
              const gr = isSelected ? GLOW_RADIUS : GLOW_RADIUS_DEFAULT;
              return (
                <g
                  key={n.id}
                  onMouseDown={(e) => handleMouseDown(e, n.id, n.x, n.y)}
                  style={{ cursor: "grab" }}
                >
                  {/* Glow */}
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r={gr}
                    fill={isDragSource ? "var(--accent)" : color}
                    opacity={dimmed ? 0.06 : isSelected || isDragSource ? 0.25 : 0.15}
                  />
                  {/* Node circle */}
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r={r}
                    fill={isDragSource ? "var(--accent)" : color}
                    opacity={dimmed ? 0.25 : 1}
                    stroke={isSelected || isDragSource ? "white" : "none"}
                    strokeWidth={2.5}
                  />
                  {/* Label */}
                  <text
                    x={n.x}
                    y={n.y + r + 14}
                    textAnchor="middle"
                    fontSize={12}
                    fontWeight={isSelected ? 600 : 500}
                    fill="var(--text-secondary)"
                    opacity={dimmed ? 0.25 : 1}
                    style={{ pointerEvents: "none" }}
                  >
                    {n.label.length > 20
                      ? n.label.slice(0, 18) + "…"
                      : n.label}
                  </text>
                </g>
              );
            })}
          </svg>
        )}

        {/* Node popover */}
        {selectedData && (
          <div
            style={{
              position: "absolute",
              top: 16,
              right: 16,
              width: 260,
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--r-lg)",
              padding: 16,
              boxShadow: "var(--shadow-lg)",
              zIndex: 5,
            }}
          >
            <div className="flex items-center justify-between" style={{ marginBottom: 10 }}>
              <div className="flex items-center gap-2">
                <span
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: "50%",
                    background: entityColors[selectedData.entity_type] || "var(--text-tertiary)",
                  }}
                />
                <span style={{ fontSize: 14, fontWeight: 600 }}>{selectedData.label}</span>
              </div>
              <button
                className="tb-btn icon"
                style={{ color: "var(--text-tertiary)" }}
                onClick={() => setSelectedNode(null)}
              >
                <X size={12} />
              </button>
            </div>
            <div className="flex items-center justify-between" style={{ fontSize: "12px", color: "var(--text-secondary)", marginBottom: 10 }}>
              <span>{entityLabels[selectedData.entity_type] || selectedData.entity_type}</span>
              <button
                className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px]"
                style={{ color: "hsl(0 65% 55%)", background: "hsla(0 65% 55% / 0.08)" }}
                onClick={() => deleteNode(selectedData.id)}
              >
                <Trash2 size={10} />
                Delete
              </button>
            </div>
            {selectedEdges.length > 0 && (
              <>
                <div style={{ fontSize: "11px", fontWeight: 600, color: "var(--text-tertiary)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>
                  Connections ({selectedEdges.length})
                </div>
                <div className="flex flex-col gap-1">
                  {selectedEdges.slice(0, 8).map((e) => {
                    const otherId =
                      e.source_node_id === selectedNode
                        ? e.target_node_id
                        : e.source_node_id;
                    const other = nodeMap.get(otherId);
                    if (!other) return null;
                    return (
                      <div
                        key={e.id}
                        className="flex items-center gap-2 rounded px-2 py-1"
                        style={{ background: "var(--bg-overlay)", fontSize: 12 }}
                      >
                        <span
                          style={{
                            width: 7,
                            height: 7,
                            borderRadius: "50%",
                            background: entityColors[other.entity_type] || "var(--text-tertiary)",
                            flexShrink: 0,
                          }}
                        />
                        <span
                          style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", cursor: "pointer" }}
                          onClick={() => setSelectedNode(otherId)}
                        >
                          {other.label}
                        </span>
                        {e.confidence !== null && (
                          <span style={{ fontSize: 10, color: "var(--text-tertiary)" }}>
                            {Math.round(e.confidence * 100)}%
                          </span>
                        )}
                        <button
                          style={{ background: "none", border: "none", color: "var(--text-tertiary)", cursor: "pointer", padding: 0, display: "flex" }}
                          title="Remove connection"
                          onClick={(ev) => { ev.stopPropagation(); deleteEdge(e.id); }}
                        >
                          <X size={10} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
