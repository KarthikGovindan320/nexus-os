"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { Trash2, RotateCcw, AlertTriangle } from "lucide-react";
import { api } from "@/lib/api";
import { formatRelativeTime } from "@/lib/utils";
import { toast } from "sonner";

interface TrashedPage {
  id: string;
  title: string;
  icon_emoji: string | null;
  deleted_at: string | null;
}

export default function TrashPage() {
  const params = useParams();
  const workspaceId = params.workspaceId as string;
  const [pages, setPages] = useState<TrashedPage[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<TrashedPage[]>(`/api/v1/workspaces/${workspaceId}/pages/trash`)
      .then(setPages)
      .catch(() => {});
  }, [workspaceId]);

  const restore = (pageId: string) => {
    api
      .post(`/api/v1/workspaces/${workspaceId}/pages/${pageId}/restore`)
      .then(() => {
        setPages((prev) => prev.filter((p) => p.id !== pageId));
        setSelected((prev) => {
          const next = new Set(prev);
          next.delete(pageId);
          return next;
        });
        toast.success("Page restored");
      })
      .catch(() => toast.error("Failed to restore"));
  };

  const permanentDelete = (pageId: string) => {
    api
      .delete(`/api/v1/workspaces/${workspaceId}/pages/${pageId}/permanent`)
      .then(() => {
        setPages((prev) => prev.filter((p) => p.id !== pageId));
        setSelected((prev) => {
          const next = new Set(prev);
          next.delete(pageId);
          return next;
        });
        toast.success("Permanently deleted");
      })
      .catch(() => toast.error("Failed to delete"));
    setConfirmDeleteId(null);
  };

  const emptyTrash = () => {
    api
      .delete(`/api/v1/workspaces/${workspaceId}/pages/trash`)
      .then(() => {
        setPages([]);
        setSelected(new Set());
        toast.success("Trash emptied");
      })
      .catch(() => toast.error("Failed to empty trash"));
    setConfirmEmpty(false);
  };

  const deleteSelected = () => {
    const ids = Array.from(selected);
    Promise.all(
      ids.map((id) =>
        api.delete(`/api/v1/workspaces/${workspaceId}/pages/${id}/permanent`),
      ),
    ).then(() => {
      setPages((prev) => prev.filter((p) => !selected.has(p.id)));
      setSelected(new Set());
      toast.success(`Deleted ${ids.length} item${ids.length > 1 ? "s" : ""} permanently`);
    });
  };

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => {
    if (selected.size === pages.length) setSelected(new Set());
    else setSelected(new Set(pages.map((p) => p.id)));
  };

  return (
    <div style={{ maxWidth: 800, margin: "0 auto", padding: "36px 32px 80px" }}>
      {/* Header */}
      <div className="flex items-center justify-between" style={{ marginBottom: 8 }}>
        <h1
          className="font-heading"
          style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em" }}
        >
          Trash
        </h1>
        {pages.length > 0 && (
          <button
            onClick={() => setConfirmEmpty(true)}
            className="flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors"
            style={{
              color: "var(--destructive)",
              background: "hsla(0 65% 55% / 0.1)",
              border: "1px solid hsla(0 65% 55% / 0.2)",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "hsla(0 65% 55% / 0.18)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "hsla(0 65% 55% / 0.1)";
            }}
          >
            <Trash2 size={12} />
            Empty trash
          </button>
        )}
      </div>
      <p
        style={{
          color: "var(--text-secondary)",
          fontSize: "13.5px",
          marginBottom: 18,
        }}
      >
        Items older than 30 days are deleted automatically. Restoring a page puts
        it back in your workspace.
      </p>

      {/* Selection bar */}
      {pages.length > 0 && (
        <div
          className="flex items-center gap-3"
          style={{
            marginBottom: 12,
            fontSize: "12.5px",
            color: "var(--text-secondary)",
          }}
        >
          <label className="flex items-center gap-2" style={{ cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={selected.size === pages.length && pages.length > 0}
              onChange={selectAll}
              style={{ accentColor: "var(--accent)" }}
            />
            {selected.size > 0
              ? `${selected.size} selected`
              : "Select all"}
          </label>
          {selected.size > 0 && (
            <button
              onClick={deleteSelected}
              className="flex items-center gap-1 rounded px-2 py-0.5 text-xs transition-colors"
              style={{
                color: "var(--destructive)",
                background: "hsla(0 65% 55% / 0.1)",
                border: "1px solid hsla(0 65% 55% / 0.15)",
              }}
            >
              <Trash2 size={11} />
              Delete selected
            </button>
          )}
        </div>
      )}

      {/* List */}
      {pages.length === 0 ? (
        <div
          className="flex flex-col items-center justify-center py-20"
          style={{ color: "var(--text-secondary)" }}
        >
          <Trash2 size={40} style={{ marginBottom: 12, opacity: 0.3 }} />
          <p style={{ fontWeight: 500, marginBottom: 4 }}>Trash is empty</p>
          <p style={{ fontSize: "12.5px" }}>
            Deleted pages will appear here for 30 days before permanent removal.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          {pages.map((page) => (
            <div
              key={page.id}
              className="sb-item"
              style={{
                padding: "10px 12px",
                justifyContent: "space-between",
                background: selected.has(page.id)
                  ? "var(--bg-hover)"
                  : undefined,
              }}
            >
              <div
                className="flex items-center gap-2.5"
                style={{ minWidth: 0, flex: 1 }}
              >
                <input
                  type="checkbox"
                  checked={selected.has(page.id)}
                  onChange={() => toggleSelect(page.id)}
                  onClick={(e) => e.stopPropagation()}
                  style={{ accentColor: "var(--accent)", flexShrink: 0 }}
                />
                <span style={{ fontSize: 18 }}>
                  {page.icon_emoji || "📄"}
                </span>
                <span
                  style={{
                    fontSize: 14,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {page.title || "Untitled"}
                </span>
                {page.deleted_at && (
                  <span
                    style={{
                      fontSize: "11.5px",
                      color: "var(--text-secondary)",
                      flexShrink: 0,
                    }}
                  >
                    {formatRelativeTime(page.deleted_at)}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5" style={{ flexShrink: 0 }}>
                <button
                  onClick={() => restore(page.id)}
                  className="flex items-center gap-1.5 rounded px-2 py-1 text-xs transition-colors"
                  style={{
                    color: "var(--text-secondary)",
                    background: "var(--bg-overlay)",
                    border: "1px solid var(--border-subtle)",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.color = "var(--text-primary)";
                    e.currentTarget.style.borderColor =
                      "var(--border-interactive)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.color = "var(--text-secondary)";
                    e.currentTarget.style.borderColor = "var(--border-subtle)";
                  }}
                >
                  <RotateCcw size={12} />
                  Restore
                </button>
                <button
                  onClick={() => setConfirmDeleteId(page.id)}
                  className="flex items-center gap-1.5 rounded px-2 py-1 text-xs transition-colors"
                  style={{
                    color: "var(--destructive)",
                    background: "hsla(0 65% 55% / 0.08)",
                    border: "1px solid hsla(0 65% 55% / 0.15)",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = "hsla(0 65% 55% / 0.15)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = "hsla(0 65% 55% / 0.08)";
                  }}
                >
                  <Trash2 size={12} />
                  Delete permanently
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Confirm empty trash dialog */}
      {confirmEmpty && (
        <>
          <div
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0,0,0,0.5)",
              zIndex: 100,
            }}
            onClick={() => setConfirmEmpty(false)}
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
              padding: "24px",
              width: "min(420px, 90vw)",
              zIndex: 101,
              boxShadow: "var(--shadow-lg)",
            }}
          >
            <div className="flex items-start gap-3" style={{ marginBottom: 16 }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: "50%",
                  background: "hsla(0 65% 55% / 0.12)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <AlertTriangle size={18} style={{ color: "var(--destructive)" }} />
              </div>
              <div>
                <h3
                  className="font-heading"
                  style={{
                    fontSize: 16,
                    fontWeight: 600,
                    marginBottom: 6,
                  }}
                >
                  Empty trash?
                </h3>
                <p
                  style={{
                    fontSize: 13.5,
                    color: "var(--text-secondary)",
                    lineHeight: 1.5,
                  }}
                >
                  This will permanently delete{" "}
                  <strong>{pages.length} item{pages.length !== 1 ? "s" : ""}</strong>{" "}
                  in trash. This cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmEmpty(false)}
                className="rounded px-3 py-1.5 text-sm"
                style={{
                  background: "var(--bg-overlay)",
                  border: "1px solid var(--border-subtle)",
                  color: "var(--text-primary)",
                }}
              >
                Cancel
              </button>
              <button
                onClick={emptyTrash}
                className="rounded px-3 py-1.5 text-sm font-medium"
                style={{
                  background: "var(--destructive)",
                  color: "white",
                  border: "none",
                }}
              >
                Delete all permanently
              </button>
            </div>
          </div>
        </>
      )}

      {/* Confirm single delete dialog */}
      {confirmDeleteId && (
        <>
          <div
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0,0,0,0.5)",
              zIndex: 100,
            }}
            onClick={() => setConfirmDeleteId(null)}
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
              padding: "24px",
              width: "min(420px, 90vw)",
              zIndex: 101,
              boxShadow: "var(--shadow-lg)",
            }}
          >
            <div className="flex items-start gap-3" style={{ marginBottom: 16 }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: "50%",
                  background: "hsla(0 65% 55% / 0.12)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <AlertTriangle size={18} style={{ color: "var(--destructive)" }} />
              </div>
              <div>
                <h3
                  className="font-heading"
                  style={{
                    fontSize: 16,
                    fontWeight: 600,
                    marginBottom: 6,
                  }}
                >
                  Delete permanently?
                </h3>
                <p
                  style={{
                    fontSize: 13.5,
                    color: "var(--text-secondary)",
                    lineHeight: 1.5,
                  }}
                >
                  This page will be permanently deleted. This cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmDeleteId(null)}
                className="rounded px-3 py-1.5 text-sm"
                style={{
                  background: "var(--bg-overlay)",
                  border: "1px solid var(--border-subtle)",
                  color: "var(--text-primary)",
                }}
              >
                Cancel
              </button>
              <button
                onClick={() => permanentDelete(confirmDeleteId)}
                className="rounded px-3 py-1.5 text-sm font-medium"
                style={{
                  background: "var(--destructive)",
                  color: "white",
                  border: "none",
                }}
              >
                Delete permanently
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
