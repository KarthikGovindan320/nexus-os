"use client";

import { useEffect } from "react";
import { useUndoStore } from "@/stores/undo";
import { Undo2, X } from "lucide-react";

export function UndoToasts() {
  const actions = useUndoStore((s) => s.actions);
  const undo = useUndoStore((s) => s.undo);
  const dismiss = useUndoStore((s) => s.dismiss);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "z" && !e.shiftKey) {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.closest("input, textarea, select, [contenteditable='true']") ||
            target.isContentEditable)
        ) {
          return;
        }
        const latest = useUndoStore.getState().actions;
        if (latest.length > 0) {
          e.preventDefault();
          undo(latest[latest.length - 1].id);
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [undo]);

  if (actions.length === 0) return null;

  return (
    <div
      style={{
        position: "fixed",
        bottom: 20,
        left: 20,
        zIndex: 9999,
        display: "flex",
        flexDirection: "column",
        gap: 8,
        pointerEvents: "none",
      }}
    >
      {actions.map((action) => (
        <div
          key={action.id}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            background: "var(--bg-surface)",
            border: "1px solid var(--border-subtle)",
            borderRadius: "var(--r-lg)",
            padding: "10px 16px",
            boxShadow: "var(--shadow-lg)",
            fontSize: 13,
            color: "var(--text-primary)",
            pointerEvents: "auto",
            animation: "slide-up 0.2s ease-out",
            minWidth: 280,
          }}
        >
          <span style={{ flex: 1 }}>{action.label}</span>
          <button
            onClick={() => undo(action.id)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 4,
              background: "none",
              border: "none",
              color: "var(--accent)",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
              padding: "2px 6px",
              borderRadius: "var(--r-sm)",
            }}
          >
            <Undo2 size={13} />
            Undo
          </button>
          <button
            onClick={() => dismiss(action.id)}
            style={{
              background: "none",
              border: "none",
              color: "var(--text-tertiary)",
              cursor: "pointer",
              padding: 2,
              display: "flex",
              alignItems: "center",
            }}
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
