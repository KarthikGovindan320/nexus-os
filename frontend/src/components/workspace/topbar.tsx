"use client";

import { useState, useCallback, useEffect } from "react";
import { useParams, usePathname, useRouter } from "next/navigation";
import {
  ChevronRight,
  Share,
  Sparkles,
  MoreHorizontal,
  Star,
  Clock,
  Copy,
  Trash2,
  FileText,
  Download,
  Check,
  PanelLeft,
} from "lucide-react";
import { toast } from "sonner";
import { useWorkspaceStore, type PageTreeItem } from "@/stores/workspace";
import { api } from "@/lib/api";
import { isMockMode } from "@/lib/mock";

function flattenTree(items: PageTreeItem[]): PageTreeItem[] {
  return items.flatMap((p) => [p, ...flattenTree(p.children)]);
}

function Breadcrumbs() {
  const pathname = usePathname();
  const { current, pageTree } = useWorkspaceStore();

  const segments = pathname.split("/").filter(Boolean);
  const crumbs: { label: string }[] = [];

  if (current) {
    crumbs.push({ label: current.name });
  }

  if (segments[1]) {
    const section = segments[1].charAt(0).toUpperCase() + segments[1].slice(1);
    crumbs.push({ label: section });
  }

  if (segments[1] === "pages" && segments[2] && segments[2] !== "new") {
    const allPages = flattenTree(pageTree);
    const page = allPages.find((p) => p.id === segments[2]);
    if (page) {
      crumbs.push({ label: page.title || "Untitled" });
    }
  }

  return (
    <div className="crumbs min-w-0 overflow-hidden">
      {crumbs.map((crumb, i) => (
        <span
          key={i}
          className={`flex items-center gap-1.5 ${i === crumbs.length - 1 ? "min-w-0" : "shrink-0"}`}
        >
          {i > 0 && <ChevronRight size={12} className="crumb-sep shrink-0" />}
          <span
            className={`crumb ${i === crumbs.length - 1 ? "last min-w-0 truncate" : "shrink-0"}`}
            title={crumb.label}
          >
            {crumb.label}
          </span>
        </span>
      ))}
    </div>
  );
}

function PresenceStack() {
  const { members } = useWorkspaceStore();
  const display = members.slice(0, 3);

  return (
    <div className="presence-stack">
      {display.map((m) => (
        <div
          key={m.user_id}
          className="avatar sm"
          style={{ background: m.avatar_color || "var(--u-1)", boxShadow: "0 0 0 2px var(--bg-base)" }}
          title={m.display_name}
        >
          {m.display_name.split(" ").map((n) => n[0]).join("").slice(0, 2)}
        </div>
      ))}
    </div>
  );
}

export function Topbar() {
  const params = useParams();
  const pathname = usePathname();
  const router = useRouter();
  const workspaceId = params.workspaceId as string;
  const {
    toggleAiPanel,
    toggleSidebar,
    sidebarCollapsed,
    aiPanelOpen,
    pageTree,
    current,
    fetchPageTree,
  } = useWorkspaceStore();

  const segments = pathname.split("/").filter(Boolean);
  const pageId =
    segments[1] === "pages" && segments[2] && segments[2] !== "new" ? segments[2] : null;

  const allPages = flattenTree(pageTree);
  const currentPage = pageId ? allPages.find((p) => p.id === pageId) : null;
  const isFavorited = currentPage?.is_favorited ?? false;

  const [copied, setCopied] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape" && moreOpen) {
        setMoreOpen(false);
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [moreOpen, toggleSidebar]);

  const toggleFavorite = () => {
    if (!pageId) return;
    api
      .post(`/api/v1/workspaces/${workspaceId}/pages/${pageId}/favorite`)
      .then(() => {
        if (current) fetchPageTree(current.id);
      })
      .catch(() => {
        toast.error("Failed to update favorite status.");
      });
  };

  const handleShare = useCallback(() => {
    const url = window.location.href;
    navigator.clipboard
      .writeText(url)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => {
        toast.error("Failed to copy link to clipboard.");
      });
  }, []);

  const handleDuplicate = useCallback(() => {
    if (!pageId || !currentPage) return;
    setMoreOpen(false);
    api
      .get<{
        title?: string;
        content_text?: string;
        icon_emoji?: string | null;
        parent_page_id?: string | null;
        cover_image_url?: string | null;
      }>(`/api/v1/workspaces/${workspaceId}/pages/${pageId}`)
      .then((fullPage) =>
        api.post<{ id: string }>(`/api/v1/workspaces/${workspaceId}/pages`, {
          title: `${fullPage.title || currentPage.title || "Untitled"} (copy)`,
          content_text: fullPage.content_text ?? "",
          icon_emoji: fullPage.icon_emoji ?? currentPage.icon_emoji,
          parent_page_id: fullPage.parent_page_id ?? currentPage.parent_page_id,
          cover_image_url: fullPage.cover_image_url ?? null,
        }),
      )
      .then((page) => {
        if (current) fetchPageTree(current.id);
        router.push(`/${workspaceId}/pages/${page.id}`);
      })
      .catch(() => {
        toast.error("Failed to duplicate page.");
      });
  }, [pageId, currentPage, workspaceId, current, fetchPageTree, router]);

  const handleDelete = useCallback(() => {
    if (!pageId) return;
    setMoreOpen(false);
    api
      .delete(`/api/v1/workspaces/${workspaceId}/pages/${pageId}`)
      .then(() => {
        if (current) fetchPageTree(current.id);
        router.push(`/${workspaceId}/pages`);
      })
      .catch(() => {
        toast.error("Failed to delete page.");
      });
  }, [pageId, workspaceId, current, fetchPageTree, router]);

  const handleExportText = useCallback(() => {
    setMoreOpen(false);
    const editorEl = document.querySelector(".tiptap-wrap .ProseMirror");
    if (!editorEl) return;
    const text = editorEl.textContent || "";
    const blob = new Blob([text], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${currentPage?.title || "page"}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  }, [currentPage]);

  return (
    <header className="topbar">
      <button
        className="tb-btn icon shrink-0"
        onClick={toggleSidebar}
        title={sidebarCollapsed ? "Expand sidebar (⌘\\)" : "Collapse sidebar (⌘\\)"}
        aria-label="Toggle sidebar"
      >
        <PanelLeft size={15} />
      </button>

      <Breadcrumbs />

      <div className="tb-right shrink-0">
        {isMockMode && (
          <span
            title="Interactive demo — changes stay local in this session"
            style={{
              fontSize: "11px",
              fontWeight: 600,
              letterSpacing: "0.02em",
              padding: "3px 8px",
              borderRadius: "999px",
              background: "var(--accent-dim)",
              color: "var(--accent)",
              border: "1px solid hsla(250 80% 65% / 0.3)",
              whiteSpace: "nowrap",
            }}
          >
            Demo Mode
          </span>
        )}
        <PresenceStack />

        <button className="tb-btn icon" title="Version history coming soon" style={{ opacity: 0.5 }}>
          <Clock size={14} />
        </button>

        {pageId && (
          <button
            className="tb-btn icon"
            title={isFavorited ? "Unfavorite" : "Favorite"}
            onClick={toggleFavorite}
            style={{ color: isFavorited ? "hsl(40 85% 55%)" : undefined }}
          >
            <Star size={14} fill={isFavorited ? "currentColor" : "none"} />
          </button>
        )}

        <button className="tb-btn ghost-border" onClick={handleShare}>
          {copied ? <Check size={14} /> : <Share size={14} />}
          <span>{copied ? "Copied!" : "Share"}</span>
        </button>

        <button
          className={`tb-btn ${aiPanelOpen ? "primary" : "icon"}`}
          onClick={toggleAiPanel}
          title="Toggle AI"
        >
          <Sparkles size={14} />
        </button>

        {pageId && (
          <div style={{ position: "relative" }}>
            <button
              className="tb-btn icon"
              title="More actions"
              onClick={() => setMoreOpen(!moreOpen)}
            >
              <MoreHorizontal size={14} />
            </button>

            {moreOpen && (
              <>
                <div
                  style={{ position: "fixed", inset: 0, zIndex: 50 }}
                  onClick={() => setMoreOpen(false)}
                />
                <div
                  style={{
                    position: "absolute",
                    top: "100%",
                    right: 0,
                    zIndex: 51,
                    background: "var(--bg-surface)",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: "var(--r-md)",
                    boxShadow: "var(--shadow-lg)",
                    padding: "4px",
                    minWidth: 160,
                    marginTop: 4,
                  }}
                >
                  <button
                    className="sb-item"
                    style={{ padding: "6px 10px", fontSize: "12.5px", width: "100%" }}
                    onClick={() => {
                      setMoreOpen(false);
                      handleShare();
                    }}
                  >
                    <Copy size={13} />
                    <span className="sb-label">Copy link</span>
                  </button>
                  <button
                    className="sb-item"
                    style={{ padding: "6px 10px", fontSize: "12.5px", width: "100%" }}
                    onClick={handleDuplicate}
                  >
                    <FileText size={13} />
                    <span className="sb-label">Duplicate</span>
                  </button>
                  <button
                    className="sb-item"
                    style={{ padding: "6px 10px", fontSize: "12.5px", width: "100%" }}
                    onClick={handleExportText}
                  >
                    <Download size={13} />
                    <span className="sb-label">Export as text</span>
                  </button>
                  <div style={{ height: 1, background: "var(--border-subtle)", margin: "4px 0" }} />
                  <button
                    className="sb-item"
                    style={{ padding: "6px 10px", fontSize: "12.5px", width: "100%", color: "var(--destructive)" }}
                    onClick={handleDelete}
                  >
                    <Trash2 size={13} />
                    <span className="sb-label">Delete page</span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {!pageId && (
          <button className="tb-btn icon" title="More" style={{ opacity: 0.5 }}>
            <MoreHorizontal size={14} />
          </button>
        )}
      </div>
    </header>
  );
}
