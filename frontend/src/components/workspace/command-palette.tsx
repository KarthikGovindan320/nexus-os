"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { Search, FileText, CheckSquare, Scale, ArrowRight } from "lucide-react";
import { api } from "@/lib/api";
import { useWorkspaceStore, type PageTreeItem } from "@/stores/workspace";

interface SearchResult {
  entity_type: string;
  id?: string;
  entity_id?: string;
  title: string;
  snippet: string;
  rank: number;
}

export function CommandPalette() {
  const params = useParams();
  const router = useRouter();
  const workspaceId = params.workspaceId as string;
  const { pageTree } = useWorkspaceStore();
  const { commandPaletteOpen, toggleCommandPalette } = useWorkspaceStore();

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const searchSeqRef = useRef(0);

  const flatPages = pageTree.flatMap(function flatten(p: PageTreeItem): PageTreeItem[] {
    return [p, ...p.children.flatMap(flatten)];
  });

  useEffect(() => {
    if (commandPaletteOpen) {
      setQuery("");
      setResults([]);
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    } else {
      if (timer.current) clearTimeout(timer.current);
      searchSeqRef.current += 1;
      setLoading(false);
    }
  }, [commandPaletteOpen]);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        toggleCommandPalette();
      }
      if (e.key === "Escape" && commandPaletteOpen) {
        toggleCommandPalette();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [commandPaletteOpen, toggleCommandPalette]);

  const doSearch = useCallback(
    (q: string) => {
      const seq = ++searchSeqRef.current;
      if (!q.trim()) {
        setResults([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      api
        .get<SearchResult[]>(`/api/v1/workspaces/${workspaceId}/search`, { q: q.trim() })
        .then((data) => {
          if (seq !== searchSeqRef.current) return;
          setResults(data || []);
          setSelectedIdx(0);
        })
        .catch(() => {
          if (seq !== searchSeqRef.current) return;
          setResults([]);
        })
        .finally(() => {
          if (seq === searchSeqRef.current) setLoading(false);
        });
    },
    [workspaceId],
  );

  const handleChange = (value: string) => {
    setQuery(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => doSearch(value), 250);
  };

  const navigate = (result: SearchResult) => {
    const entityId = result.id ?? result.entity_id;
    toggleCommandPalette();
    if (result.entity_type === "page" && entityId) {
      router.push(`/${workspaceId}/pages/${entityId}`);
    } else if (result.entity_type === "task") {
      router.push(`/${workspaceId}/tasks`);
    } else if (result.entity_type === "decision") {
      router.push(`/${workspaceId}/decisions`);
    }
  };

  const navigateToPage = (pageId: string) => {
    toggleCommandPalette();
    router.push(`/${workspaceId}/pages/${pageId}`);
  };

  const displayItems: { type: "result" | "page"; data: SearchResult | PageTreeItem }[] = query.trim()
    ? results.map((r) => ({ type: "result" as const, data: r }))
    : flatPages.slice(0, 8).map((p) => ({ type: "page" as const, data: p }));

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(0, Math.min(i + 1, displayItems.length - 1)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && displayItems[selectedIdx]) {
      e.preventDefault();
      const item = displayItems[selectedIdx];
      if (item.type === "result") {
        navigate(item.data as SearchResult);
      } else {
        navigateToPage((item.data as PageTreeItem).id);
      }
    }
  };

  if (!commandPaletteOpen) return null;

  return (
    <>
      <div
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0,0,0,0.5)",
          zIndex: 100,
        }}
        onClick={toggleCommandPalette}
      />
      <div
        style={{
          position: "fixed",
          top: "20%",
          left: "50%",
          transform: "translateX(-50%)",
          width: "min(560px, 90vw)",
          zIndex: 101,
          background: "var(--bg-surface)",
          border: "1px solid var(--border-subtle)",
          borderRadius: "var(--r-lg)",
          boxShadow: "var(--shadow-lg)",
          overflow: "hidden",
        }}
      >
        <div
          className="flex items-center gap-2.5"
          style={{
            padding: "12px 16px",
            borderBottom: "1px solid var(--border-subtle)",
          }}
        >
          <Search size={16} style={{ color: "var(--text-secondary)", flexShrink: 0 }} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => handleChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search or jump to..."
            style={{
              flex: 1,
              background: "transparent",
              border: "none",
              outline: "none",
              color: "var(--text-primary)",
              fontSize: 14,
              fontFamily: "inherit",
            }}
          />
          {loading && (
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-accent border-t-transparent" />
          )}
          <span
            style={{
              fontSize: "11px",
              color: "var(--text-tertiary)",
              padding: "2px 6px",
              background: "var(--bg-overlay)",
              borderRadius: "var(--r-sm)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            ESC
          </span>
        </div>

        <div style={{ maxHeight: 360, overflowY: "auto", padding: "4px" }}>
          {!query.trim() && displayItems.length > 0 && (
            <div
              style={{
                fontSize: "11px",
                fontWeight: 500,
                color: "var(--text-tertiary)",
                padding: "8px 12px 4px",
                textTransform: "uppercase",
                letterSpacing: "0.05em",
              }}
            >
              Recent pages
            </div>
          )}

          {displayItems.map((item, idx) => {
            if (item.type === "result") {
              const r = item.data as SearchResult;
              const entityId = r.id ?? r.entity_id ?? String(idx);
              return (
                <button
                  key={`${r.entity_type}-${entityId}`}
                  className="sb-item"
                  data-active={idx === selectedIdx || undefined}
                  onClick={() => navigate(r)}
                  style={{
                    padding: "8px 12px",
                    textAlign: "left",
                    width: "100%",
                    background: idx === selectedIdx ? "var(--bg-overlay)" : undefined,
                    borderRadius: "var(--r-sm)",
                  }}
                >
                  <span className="sb-icon" style={{ color: "var(--text-secondary)" }}>
                    {r.entity_type === "page" ? (
                      <FileText size={15} />
                    ) : r.entity_type === "decision" ? (
                      <Scale size={15} />
                    ) : (
                      <CheckSquare size={15} />
                    )}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 500 }}>{r.title}</div>
                  </div>
                  <ArrowRight size={12} style={{ color: "var(--text-tertiary)", flexShrink: 0 }} />
                </button>
              );
            } else {
              const p = item.data as PageTreeItem;
              return (
                <button
                  key={p.id}
                  className="sb-item"
                  data-active={idx === selectedIdx || undefined}
                  onClick={() => navigateToPage(p.id)}
                  style={{
                    padding: "8px 12px",
                    textAlign: "left",
                    width: "100%",
                    background: idx === selectedIdx ? "var(--bg-overlay)" : undefined,
                    borderRadius: "var(--r-sm)",
                  }}
                >
                  <span className="sb-emoji">{p.icon_emoji || "📄"}</span>
                  <span className="sb-label" style={{ fontSize: 13 }}>{p.title || "Untitled"}</span>
                  <ArrowRight size={12} style={{ color: "var(--text-tertiary)", flexShrink: 0 }} />
                </button>
              );
            }
          })}

          {query.trim() && results.length === 0 && !loading && (
            <div
              className="flex flex-col items-center justify-center py-8"
              style={{ color: "var(--text-secondary)" }}
            >
              <Search size={24} style={{ marginBottom: 6, opacity: 0.3 }} />
              <p style={{ fontSize: "12.5px" }}>No results for &ldquo;{query}&rdquo;</p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
