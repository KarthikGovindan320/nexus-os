"use client";

import { useState } from "react";
import { useRouter, useParams } from "next/navigation";
import { Plus, FileText, Search } from "lucide-react";
import { useWorkspaceStore } from "@/stores/workspace";

export default function PagesListPage() {
  const router = useRouter();
  const params = useParams();
  const workspaceId = params.workspaceId as string;
  const { pageTree } = useWorkspaceStore();
  const [query, setQuery] = useState("");

  const allPages = pageTree.flatMap(function flatten(p): typeof pageTree {
    return [p, ...p.children.flatMap(flatten)];
  });

  const filtered = query.trim()
    ? allPages.filter((p) => (p.title || "Untitled").toLowerCase().includes(query.toLowerCase()))
    : allPages;

  return (
    <div style={{ maxWidth: 800, margin: "0 auto", padding: "36px 32px 80px" }}>
      <div className="flex items-center justify-between" style={{ marginBottom: 24 }}>
        <h1 className="font-heading" style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em" }}>
          All Pages
        </h1>
        <button
          className="tb-btn primary"
          onClick={() => router.push(`/${workspaceId}/pages/new`)}
        >
          <Plus size={14} />
          New page
        </button>
      </div>

      {/* Search */}
      <div
        className="sb-search"
        style={{ marginBottom: 20, maxWidth: "100%", cursor: "text" }}
      >
        <Search size={14} />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search pages..."
          style={{
            background: "transparent",
            border: "none",
            outline: "none",
            color: "var(--text-primary)",
            fontSize: "inherit",
            fontFamily: "inherit",
            flex: 1,
          }}
        />
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20" style={{ color: "var(--text-secondary)" }}>
          <FileText size={40} style={{ marginBottom: 12, opacity: 0.3 }} />
          <p style={{ fontWeight: 500, marginBottom: 4 }}>{query ? "No matching pages" : "No pages yet"}</p>
          <p style={{ fontSize: "12.5px" }}>{query ? "Try a different search term." : "Create your first page to get started."}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          {filtered.map((page) => (
            <button
              key={page.id}
              className="sb-item"
              onClick={() => router.push(`/${workspaceId}/pages/${page.id}`)}
              style={{ padding: "10px 12px" }}
            >
              <span className="sb-emoji" style={{ fontSize: 18 }}>{page.icon_emoji || "📄"}</span>
              <span className="sb-label" style={{ fontSize: 14 }}>{page.title || "Untitled"}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
