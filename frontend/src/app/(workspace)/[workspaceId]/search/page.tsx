"use client";

import { useState, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { Search, FileText, CheckSquare } from "lucide-react";
import { api } from "@/lib/api";

interface SearchResult {
  entity_type: string;
  entity_id: string;
  title: string;
  snippet: string;
  rank: number;
}

export default function SearchPage() {
  const params = useParams();
  const router = useRouter();
  const workspaceId = params.workspaceId as string;
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const doSearch = useCallback(
    (q: string) => {
      if (!q.trim()) {
        setResults([]);
        setSearched(false);
        return;
      }
      setLoading(true);
      api
        .get<SearchResult[]>(`/api/v1/workspaces/${workspaceId}/search`, { q: q.trim() })
        .then((data) => {
          setResults(data || []);
          setSearched(true);
        })
        .catch(() => {
          setResults([]);
          setSearched(true);
        })
        .finally(() => setLoading(false));
    },
    [workspaceId],
  );

  const handleChange = (value: string) => {
    setQuery(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => doSearch(value), 300);
  };

  const handleClick = (result: SearchResult) => {
    if (result.entity_type === "page") {
      router.push(`/${workspaceId}/pages/${result.entity_id}`);
    } else if (result.entity_type === "task") {
      router.push(`/${workspaceId}/tasks`);
    }
  };

  return (
    <div style={{ maxWidth: 800, margin: "0 auto", padding: "36px 32px 80px" }}>
      <h1
        className="font-heading"
        style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em", marginBottom: 24 }}
      >
        Search
      </h1>

      <div
        className="flex items-center gap-2.5"
        style={{
          background: "var(--bg-surface)",
          border: "1px solid var(--border-subtle)",
          borderRadius: "var(--r-md)",
          padding: "10px 14px",
          marginBottom: 24,
        }}
      >
        <Search size={16} style={{ color: "var(--text-secondary)", flexShrink: 0 }} />
        <input
          autoFocus
          value={query}
          onChange={(e) => handleChange(e.target.value)}
          placeholder="Search pages, tasks..."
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
      </div>

      {searched && results.length === 0 && (
        <div
          className="flex flex-col items-center justify-center py-16"
          style={{ color: "var(--text-secondary)" }}
        >
          <Search size={32} style={{ marginBottom: 8, opacity: 0.3 }} />
          <p style={{ fontSize: 13.5 }}>No results found for &ldquo;{query}&rdquo;</p>
        </div>
      )}

      {results.length > 0 && (
        <div className="flex flex-col gap-1">
          {results.map((r) => (
            <button
              key={`${r.entity_type}-${r.entity_id}`}
              className="sb-item"
              onClick={() => handleClick(r)}
              style={{ padding: "10px 12px", textAlign: "left" }}
            >
              <span className="sb-icon" style={{ color: "var(--text-secondary)" }}>
                {r.entity_type === "page" ? <FileText size={16} /> : <CheckSquare size={16} />}
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 500 }}>{r.title}</div>
                {r.snippet && (
                  <div
                    style={{
                      fontSize: "12.5px",
                      color: "var(--text-secondary)",
                      marginTop: 2,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                    dangerouslySetInnerHTML={{ __html: r.snippet }}
                  />
                )}
              </div>
              <span
                style={{
                  fontSize: "11px",
                  color: "var(--text-secondary)",
                  textTransform: "capitalize",
                  flexShrink: 0,
                }}
              >
                {r.entity_type}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
