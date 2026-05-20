"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useParams } from "next/navigation";
import {
  PenTool,
  Plus,
  Trash2,
  ChevronLeft,
  MousePointer2,
  Edit3,
  Square,
  ArrowUpRight,
  Type,
  StickyNote,
  ZoomIn,
  ZoomOut,
  Share2,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatRelativeTime } from "@/lib/utils";
import { toast } from "sonner";

interface Whiteboard {
  id: string;
  title: string;
  thumbnail_url: string | null;
  created_at: string;
  updated_at: string;
}

interface StickyItem {
  id: string;
  x: number;
  y: number;
  text: string;
  color: "yellow" | "blue" | "pink" | "green";
}

interface ShapeItem {
  id: string;
  type: "rect" | "arrow" | "text" | "pen";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  text?: string;
  points?: number[];
  color: string;
}

interface CanvasState {
  stickies: StickyItem[];
  shapes: ShapeItem[];
}

const stickyColors: Record<string, { bg: string; text: string }> = {
  yellow: { bg: "hsl(50 95% 70%)", text: "rgba(0,0,0,0.8)" },
  blue: { bg: "hsl(210 90% 75%)", text: "rgba(0,0,0,0.8)" },
  pink: { bg: "hsl(330 80% 80%)", text: "rgba(0,0,0,0.8)" },
  green: { bg: "hsl(142 60% 70%)", text: "rgba(0,0,0,0.8)" },
};

const tools = [
  { id: "select", icon: MousePointer2, label: "Select" },
  { id: "pen", icon: Edit3, label: "Pen" },
  { id: "rect", icon: Square, label: "Rectangle" },
  { id: "arrow", icon: ArrowUpRight, label: "Arrow" },
  { id: "text", icon: Type, label: "Text" },
  { id: "sticky", icon: StickyNote, label: "Sticky" },
];

export default function WhiteboardsPage() {
  const params = useParams();
  const workspaceId = params.workspaceId as string;
  const [boards, setBoards] = useState<Whiteboard[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [activeTool, setActiveTool] = useState("select");
  const [zoom, setZoom] = useState(100);
  const [stickies, setStickies] = useState<StickyItem[]>([]);
  const [shapes, setShapes] = useState<ShapeItem[]>([]);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [drawing, setDrawing] = useState(false);
  const [drawStart, setDrawStart] = useState({ x: 0, y: 0 });
  const [currentShape, setCurrentShape] = useState<ShapeItem | null>(null);
  const [penPoints, setPenPoints] = useState<number[]>([]);
  const canvasRef = useRef<HTMLDivElement>(null);
  const stickyCount = useRef(0);
  const saveTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(() => {
    api
      .get<Whiteboard[]>(`/api/v1/workspaces/${workspaceId}/whiteboards`)
      .then(setBoards)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [workspaceId]);

  useEffect(() => { load(); }, [load]);

  const loadCanvasState = useCallback((boardId: string) => {
    api
      .get<{ crdt_state?: string }>(`/api/v1/workspaces/${workspaceId}/whiteboards/${boardId}`)
      .then((wb) => {
        if (wb.crdt_state) {
          try {
            const state: CanvasState = JSON.parse(wb.crdt_state);
            setStickies(state.stickies || []);
            setShapes(state.shapes || []);
          } catch { /* ignore parse errors */ }
        }
      })
      .catch(() => {});
  }, [workspaceId]);

  const saveCanvasState = useCallback((boardId: string, s: StickyItem[], sh: ShapeItem[]) => {
    if (saveTimeout.current) clearTimeout(saveTimeout.current);
    saveTimeout.current = setTimeout(() => {
      const state: CanvasState = { stickies: s, shapes: sh };
      api.put(`/api/v1/workspaces/${workspaceId}/whiteboards/${boardId}`, {
        crdt_state: JSON.stringify(state),
      }).catch(() => {});
    }, 1000);
  }, [workspaceId]);

  useEffect(() => {
    if (selectedId) saveCanvasState(selectedId, stickies, shapes);
  }, [stickies, shapes, selectedId, saveCanvasState]);

  const create = async () => {
    setCreating(true);
    try {
      await api.post(`/api/v1/workspaces/${workspaceId}/whiteboards`, {
        title: "Untitled whiteboard",
      });
      load();
      toast.success("Whiteboard created");
    } catch {
      toast.error("Failed to create");
    } finally {
      setCreating(false);
    }
  };

  const deleteBoard = (id: string) => {
    api.delete(`/api/v1/workspaces/${workspaceId}/whiteboards/${id}`).then(() => {
      if (selectedId === id) setSelectedId(null);
      load();
    });
  };

  const addSticky = (x: number, y: number) => {
    const colors: StickyItem["color"][] = ["yellow", "blue", "pink", "green"];
    stickyCount.current++;
    setStickies((prev) => [
      ...prev,
      {
        id: `s-${Date.now()}`,
        x,
        y,
        text: "",
        color: colors[stickyCount.current % 4],
      },
    ]);
  };

  const getPos = (e: React.MouseEvent) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    const pos = getPos(e);
    if (activeTool === "sticky") {
      addSticky(pos.x - 60, pos.y - 40);
      setActiveTool("select");
      return;
    }
    if (activeTool === "text") {
      const text = prompt("Enter text:");
      if (text) {
        setShapes((prev) => [
          ...prev,
          { id: `sh-${Date.now()}`, type: "text", x1: pos.x, y1: pos.y, x2: pos.x, y2: pos.y, text, color: "var(--text-primary)" },
        ]);
      }
      setActiveTool("select");
      return;
    }
    if (activeTool === "rect" || activeTool === "arrow") {
      setDrawing(true);
      setDrawStart(pos);
      setCurrentShape({
        id: `sh-${Date.now()}`,
        type: activeTool,
        x1: pos.x, y1: pos.y, x2: pos.x, y2: pos.y,
        color: activeTool === "rect" ? "var(--accent)" : "var(--text-secondary)",
      });
      return;
    }
    if (activeTool === "pen") {
      setDrawing(true);
      setPenPoints([pos.x, pos.y]);
      return;
    }
  };

  const handleStickyMouseDown = (
    e: React.MouseEvent,
    id: string,
    sticky: StickyItem,
  ) => {
    if (activeTool !== "select") return;
    e.stopPropagation();
    setDragId(id);
    const pos = getPos(e);
    setDragOffset({ x: pos.x - sticky.x, y: pos.y - sticky.y });
  };

  const handleCanvasMouseMove = (e: React.MouseEvent) => {
    const pos = getPos(e);
    if (dragId) {
      setStickies((prev) =>
        prev.map((s) => (s.id === dragId ? { ...s, x: pos.x - dragOffset.x, y: pos.y - dragOffset.y } : s)),
      );
      return;
    }
    if (drawing && currentShape && (activeTool === "rect" || activeTool === "arrow")) {
      setCurrentShape({ ...currentShape, x2: pos.x, y2: pos.y });
      return;
    }
    if (drawing && activeTool === "pen") {
      setPenPoints((prev) => [...prev, pos.x, pos.y]);
      return;
    }
  };

  const handleCanvasMouseUp = () => {
    if (dragId) { setDragId(null); return; }
    if (drawing && currentShape && (activeTool === "rect" || activeTool === "arrow")) {
      if (Math.abs(currentShape.x2 - currentShape.x1) > 5 || Math.abs(currentShape.y2 - currentShape.y1) > 5) {
        setShapes((prev) => [...prev, currentShape]);
      }
      setCurrentShape(null);
      setDrawing(false);
      return;
    }
    if (drawing && activeTool === "pen" && penPoints.length > 4) {
      setShapes((prev) => [
        ...prev,
        { id: `sh-${Date.now()}`, type: "pen", x1: 0, y1: 0, x2: 0, y2: 0, points: penPoints, color: "var(--text-primary)" },
      ]);
    }
    setPenPoints([]);
    setDrawing(false);
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      </div>
    );
  }

  const selected = selectedId ? boards.find((b) => b.id === selectedId) : null;

  // Canvas view
  if (selected) {
    return (
      <div className="flex flex-col" style={{ height: "100%" }}>
        {/* Header */}
        <div
          className="flex items-center gap-3"
          style={{
            padding: "10px 16px",
            borderBottom: "1px solid var(--border-subtle)",
            background: "var(--bg-surface)",
            flexShrink: 0,
          }}
        >
          <button className="tb-btn icon" onClick={() => setSelectedId(null)}>
            <ChevronLeft size={16} />
          </button>
          <div style={{ flex: 1 }}>
            <div className="font-heading" style={{ fontSize: 16, fontWeight: 600 }}>
              {selected.title}
            </div>
            <div style={{ fontSize: "11.5px", color: "var(--text-secondary)" }}>
              Last edit {formatRelativeTime(selected.updated_at)}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              className="tb-btn icon"
              onClick={() => setZoom((z) => Math.min(z + 10, 200))}
              title="Zoom in"
            >
              <ZoomIn size={14} />
            </button>
            <span style={{ fontSize: "11.5px", color: "var(--text-secondary)", minWidth: 36, textAlign: "center" }}>
              {zoom}%
            </span>
            <button
              className="tb-btn icon"
              onClick={() => setZoom((z) => Math.max(z - 10, 50))}
              title="Zoom out"
            >
              <ZoomOut size={14} />
            </button>
          </div>
          <button
            className="flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs"
            style={{ background: "var(--bg-overlay)", border: "1px solid var(--border-subtle)", color: "var(--text-secondary)" }}
          >
            <Share2 size={12} />
            Share
          </button>
        </div>

        <div className="flex" style={{ flex: 1, overflow: "hidden" }}>
          {/* Toolbar */}
          <div
            className="flex flex-col items-center gap-1"
            style={{
              width: 44,
              padding: "12px 6px",
              background: "var(--bg-surface)",
              borderRight: "1px solid var(--border-subtle)",
              flexShrink: 0,
            }}
          >
            {tools.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  className="grid place-items-center rounded"
                  style={{
                    width: 32,
                    height: 32,
                    background: activeTool === t.id ? "var(--accent-dim)" : "transparent",
                    color: activeTool === t.id ? "var(--accent)" : "var(--text-secondary)",
                    border: "none",
                    cursor: "pointer",
                    transition: "all 0.12s",
                  }}
                  title={t.label}
                  onClick={() => setActiveTool(t.id)}
                >
                  <Icon size={16} />
                </button>
              );
            })}
            <div style={{ height: 1, width: 20, background: "var(--border-subtle)", margin: "4px 0" }} />
            <button
              className="grid place-items-center rounded"
              style={{ width: 32, height: 32, color: "var(--text-tertiary)", cursor: "pointer" }}
              title="Clear canvas"
              onClick={() => {
                setStickies([]);
                setShapes([]);
                toast.success("Canvas cleared");
              }}
            >
              <Trash2 size={14} />
            </button>
          </div>

          {/* Canvas */}
          <div
            ref={canvasRef}
            className="relative"
            style={{
              flex: 1,
              overflow: "hidden",
              cursor: activeTool === "select" ? "default" : "crosshair",
            }}
            onMouseDown={handleCanvasMouseDown}
            onMouseMove={handleCanvasMouseMove}
            onMouseUp={handleCanvasMouseUp}
          >
            {/* Dot grid + shapes SVG */}
            <svg
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
            >
              <defs>
                <pattern
                  id="wb-dots"
                  width={32}
                  height={32}
                  patternUnits="userSpaceOnUse"
                >
                  <circle cx={2} cy={2} r={1} fill="var(--border-subtle)" />
                </pattern>
                <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
                  <polygon points="0 0, 10 3.5, 0 7" fill="var(--text-secondary)" />
                </marker>
              </defs>
              <rect width="100%" height="100%" fill="url(#wb-dots)" />

              {/* Shapes */}
              {[...shapes, ...(currentShape ? [currentShape] : [])].map((sh) => {
                if (sh.type === "rect") {
                  const x = Math.min(sh.x1, sh.x2);
                  const y = Math.min(sh.y1, sh.y2);
                  const w = Math.abs(sh.x2 - sh.x1);
                  const h = Math.abs(sh.y2 - sh.y1);
                  return (
                    <rect key={sh.id} x={x} y={y} width={w} height={h}
                      fill="none" stroke={sh.color} strokeWidth={2} rx={4} />
                  );
                }
                if (sh.type === "arrow") {
                  return (
                    <line key={sh.id} x1={sh.x1} y1={sh.y1} x2={sh.x2} y2={sh.y2}
                      stroke={sh.color} strokeWidth={2} markerEnd="url(#arrowhead)" />
                  );
                }
                if (sh.type === "text" && sh.text) {
                  return (
                    <text key={sh.id} x={sh.x1} y={sh.y1}
                      fill={sh.color} fontSize={16} fontFamily="inherit" fontWeight={500}>
                      {sh.text}
                    </text>
                  );
                }
                if (sh.type === "pen" && sh.points && sh.points.length > 2) {
                  let d = `M ${sh.points[0]} ${sh.points[1]}`;
                  for (let i = 2; i < sh.points.length; i += 2) {
                    d += ` L ${sh.points[i]} ${sh.points[i + 1]}`;
                  }
                  return (
                    <path key={sh.id} d={d} fill="none" stroke={sh.color}
                      strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                  );
                }
                return null;
              })}

              {/* Active pen stroke */}
              {drawing && activeTool === "pen" && penPoints.length > 2 && (
                <path
                  d={`M ${penPoints[0]} ${penPoints[1]}` + penPoints.slice(2).reduce((acc, v, i) => acc + (i % 2 === 0 ? ` L ${v}` : ` ${v}`), "")}
                  fill="none" stroke="var(--text-primary)" strokeWidth={2}
                  strokeLinecap="round" strokeLinejoin="round"
                />
              )}
            </svg>

            {/* Stickies */}
            {stickies.map((s) => {
              const c = stickyColors[s.color];
              return (
                <div
                  key={s.id}
                  style={{
                    position: "absolute",
                    left: s.x,
                    top: s.y,
                    width: 140,
                    minHeight: 80,
                    background: c.bg,
                    color: c.text,
                    borderRadius: 4,
                    padding: "10px 12px",
                    fontSize: 13,
                    fontWeight: 500,
                    boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
                    cursor: activeTool === "select" ? "grab" : "default",
                    userSelect: "none",
                    zIndex: dragId === s.id ? 10 : 1,
                  }}
                  onMouseDown={(e) => handleStickyMouseDown(e, s.id, s)}
                >
                  <div
                    contentEditable
                    suppressContentEditableWarning
                    style={{
                      outline: "none",
                      minHeight: 40,
                      cursor: "text",
                    }}
                    onBlur={(e) => {
                      const text = e.currentTarget.textContent || "";
                      setStickies((prev) =>
                        prev.map((st) =>
                          st.id === s.id ? { ...st, text } : st,
                        ),
                      );
                    }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {s.text || "Click to type..."}
                  </div>
                </div>
              );
            })}

            {/* Empty state hint */}
            {stickies.length === 0 && (
              <div
                className="flex flex-col items-center justify-center"
                style={{
                  position: "absolute",
                  inset: 0,
                  color: "var(--text-tertiary)",
                  pointerEvents: "none",
                }}
              >
                <StickyNote size={32} style={{ opacity: 0.3, marginBottom: 8 }} />
                <p style={{ fontSize: 14, fontWeight: 500 }}>
                  Select the sticky tool and click to add notes
                </p>
                <p style={{ fontSize: 12.5, marginTop: 4 }}>
                  Or use pen, rectangle, and arrow tools to draw
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // List view
  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: "36px 32px 80px" }}>
      <div className="flex items-center justify-between" style={{ marginBottom: 6 }}>
        <div>
          <h1 className="font-heading" style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em" }}>
            Whiteboards
          </h1>
          <p style={{ fontSize: "13px", color: "var(--text-secondary)", marginTop: 4 }}>
            Collaborative canvases for visual thinking and brainstorming.
          </p>
        </div>
        <button className="tb-btn primary" onClick={create} disabled={creating}>
          <Plus size={14} />
          {creating ? "Creating..." : "New whiteboard"}
        </button>
      </div>

      {boards.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20" style={{ color: "var(--text-secondary)", marginTop: 10 }}>
          <PenTool size={40} style={{ marginBottom: 12, opacity: 0.3 }} />
          <p style={{ fontWeight: 500, marginBottom: 4 }}>No whiteboards yet</p>
          <p style={{ fontSize: "12.5px" }}>Create a collaborative canvas for visual thinking.</p>
        </div>
      ) : (
        <div
          className="grid gap-3"
          style={{ gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", marginTop: 20 }}
        >
          {boards.map((board) => (
            <div
              key={board.id}
              className="rounded-[var(--r-lg)] overflow-hidden"
              style={{
                background: "var(--bg-surface)",
                border: "1px solid var(--border-subtle)",
                cursor: "pointer",
                transition: "border-color 0.15s",
              }}
              onClick={() => {
                setSelectedId(board.id);
                setStickies([]);
                setShapes([]);
                loadCanvasState(board.id);
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = "var(--border-interactive)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = "var(--border-subtle)";
              }}
            >
              <div
                className="grid place-items-center relative"
                style={{
                  height: 120,
                  background: "var(--bg-overlay)",
                  borderBottom: "1px solid var(--border-subtle)",
                }}
              >
                {/* Mini dot grid preview */}
                <svg style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
                  <defs>
                    <pattern id={`dots-${board.id}`} width={16} height={16} patternUnits="userSpaceOnUse">
                      <circle cx={2} cy={2} r={0.5} fill="var(--border-subtle)" />
                    </pattern>
                  </defs>
                  <rect width="100%" height="100%" fill={`url(#dots-${board.id})`} />
                </svg>
                <PenTool size={28} style={{ color: "var(--text-tertiary)", opacity: 0.3, position: "relative" }} />
              </div>
              <div className="p-3">
                <div className="flex items-center justify-between mb-1">
                  <span style={{ fontSize: 14, fontWeight: 500 }}>{board.title}</span>
                  <button
                    className="tb-btn icon"
                    style={{ color: "var(--text-tertiary)" }}
                    title="Delete"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteBoard(board.id);
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <span style={{ fontSize: "11.5px", color: "var(--text-tertiary)" }}>
                  Updated {formatRelativeTime(board.updated_at)}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
