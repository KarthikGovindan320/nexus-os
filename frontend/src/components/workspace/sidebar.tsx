"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter, usePathname } from "next/navigation";
import { toast } from "sonner";
import {
  Home,
  Search,
  Inbox,
  CheckSquare,
  FileText,
  Settings,
  Trash2,
  ChevronDown,
  ChevronRight,
  Plus,
  MoreHorizontal,
  Star,
  Share2,

  Workflow,
  Scale,
  Bot,
  PenTool,
  Activity,
  Video,
  LogOut,
} from "lucide-react";
import { useAuthStore } from "@/stores/auth";
import { useWorkspaceStore, type PageTreeItem } from "@/stores/workspace";
import { api } from "@/lib/api";

const navItems = [
  { id: "home", label: "Home", icon: Home },
  { id: "search", label: "Search", icon: Search },
  { id: "inbox", label: "Inbox", icon: Inbox },
] as const;

function flattenPageTree(items: PageTreeItem[]): PageTreeItem[] {
  return items.flatMap((p) => [p, ...flattenPageTree(p.children)]);
}

const secondaryNav = [
  { id: "tasks", label: "Tasks", icon: CheckSquare },
  { id: "pages", label: "All Pages", icon: FileText },
  { id: "graph", label: "Graph", icon: Share2 },
  { id: "workflows", label: "Workflows", icon: Workflow },
  { id: "decisions", label: "Decisions", icon: Scale },
  { id: "meetings", label: "Meetings", icon: Video },
  { id: "agents", label: "AI Agents", icon: Bot },
  { id: "whiteboards", label: "Whiteboards", icon: PenTool },
  { id: "health", label: "Health", icon: Activity },
] as const;

function SidebarItem({
  icon: Icon,
  label,
  active,
  badge,
  kbd,
  onClick,
}: {
  icon: React.ComponentType<{ size?: number }>;
  label: string;
  active?: boolean;
  badge?: number;
  kbd?: string;
  onClick?: () => void;
}) {
  return (
    <button
      className="sb-item"
      data-active={active || undefined}
      onClick={onClick}
    >
      <span className="sb-icon">
        <Icon size={16} />
      </span>
      <span className="sb-label">{label}</span>
      {badge ? <span className="sb-badge">{badge}</span> : null}
      {kbd ? <span className="sb-kbd">{kbd}</span> : null}
    </button>
  );
}

function PageTreeNode({
  item,
  depth = 0,
  workspaceId,
}: {
  item: PageTreeItem;
  depth?: number;
  workspaceId: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const isActive = pathname === `/${workspaceId}/pages/${item.id}`;
  const current = useWorkspaceStore((s) => s.current);
  const fetchPageTree = useWorkspaceStore((s) => s.fetchPageTree);

  const createChild = (e: React.MouseEvent) => {
    e.stopPropagation();
    api
      .post<{ id: string }>(`/api/v1/workspaces/${workspaceId}/pages`, {
        title: "Untitled",
        parent_page_id: item.id,
      })
      .then((page) => {
        setOpen(true);
        if (current) fetchPageTree(current.id);
        router.push(`/${workspaceId}/pages/${page.id}`);
      })
      .catch(() => {
        toast.error("Failed to create sub-page.");
      });
  };

  const deletePage = () => {
    setMenuOpen(false);
    api
      .delete(`/api/v1/workspaces/${workspaceId}/pages/${item.id}`)
      .then(() => {
        if (current) fetchPageTree(current.id);
        if (isActive) router.push(`/${workspaceId}/pages`);
      })
      .catch(() => {
        toast.error("Failed to delete page.");
      });
  };

  const toggleFavorite = () => {
    setMenuOpen(false);
    api
      .post(`/api/v1/workspaces/${workspaceId}/pages/${item.id}/favorite`)
      .then(() => {
        if (current) fetchPageTree(current.id);
      })
      .catch(() => {
        toast.error("Failed to update favorite status.");
      });
  };

  return (
    <div style={{ position: "relative" }}>
      <button
        className="sb-item"
        data-active={isActive || undefined}
        style={{ paddingLeft: 8 + depth * 16 }}
        onClick={() => router.push(`/${workspaceId}/pages/${item.id}`)}
      >
        {item.children.length > 0 ? (
          <span
            className="sb-tree-chev"
            data-open={open || undefined}
            onClick={(e) => { e.stopPropagation(); setOpen(!open); }}
          >
            <ChevronRight size={12} />
          </span>
        ) : (
          <span style={{ width: 16, flexShrink: 0 }} />
        )}
        <span className="sb-emoji">{item.icon_emoji || "📄"}</span>
        <span className="sb-label">{item.title || "Untitled"}</span>
        <span className="sb-actions">
          <span
            className="sb-action-btn"
            onClick={(e) => { e.stopPropagation(); setMenuOpen(!menuOpen); }}
          >
            <MoreHorizontal size={14} />
          </span>
          <span className="sb-action-btn" onClick={createChild}>
            <Plus size={14} />
          </span>
        </span>
      </button>

      {menuOpen && (
        <>
          <div
            style={{ position: "fixed", inset: 0, zIndex: 50 }}
            onClick={() => setMenuOpen(false)}
          />
          <div
            style={{
              position: "absolute",
              top: "100%",
              left: 8 + depth * 16,
              zIndex: 51,
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--r-md)",
              boxShadow: "var(--shadow-lg)",
              padding: "4px",
              minWidth: 140,
            }}
          >
            <button
              className="sb-item"
              style={{ padding: "6px 10px", fontSize: "12.5px", width: "100%" }}
              onClick={toggleFavorite}
            >
              <Star size={13} />
              <span className="sb-label">{item.is_favorited ? "Unfavorite" : "Favorite"}</span>
            </button>
            <button
              className="sb-item"
              style={{ padding: "6px 10px", fontSize: "12.5px", width: "100%", color: "var(--destructive)" }}
              onClick={deletePage}
            >
              <Trash2 size={13} />
              <span className="sb-label">Delete</span>
            </button>
          </div>
        </>
      )}

      {open && item.children.map((child) => (
        <PageTreeNode key={child.id} item={child} depth={depth + 1} workspaceId={workspaceId} />
      ))}
    </div>
  );
}

export function Sidebar() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();
  const workspaceId = params.workspaceId as string;

  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const { current, pageTree, unreadCount } = useWorkspaceStore();
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const favorites = flattenPageTree(pageTree).filter((p) => p.is_favorited);
  const topLevel = pageTree.filter((p) => !p.parent_page_id);

  useEffect(() => {
    if (!userMenuOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") setUserMenuOpen(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [userMenuOpen]);

  const activeNav = pathname.split("/")[2] || "home";

  return (
    <aside className="sidebar">
      {/* Top: workspace switcher + search */}
      <div className="sb-top">
        <button className="ws-switcher" onClick={() => router.push("/workspaces")}>
          <div className="ws-logo">
            {current?.icon_emoji || current?.name?.charAt(0) || "N"}
          </div>
          <span className="ws-name">{current?.name || "NexusOS"}</span>
          <ChevronDown size={14} className="ws-chev" />
        </button>

        <button className="sb-search" onClick={() => useWorkspaceStore.getState().toggleCommandPalette()}>
          <Search size={14} />
          <span>Quick Search</span>
          <span className="kbd">⌘K</span>
        </button>
      </div>

      {/* Scrollable area */}
      <div className="sb-scroll">
        {/* Primary nav */}
        <div className="sb-section">
          <div className="sb-nav">
            {navItems.map((item) => (
              <SidebarItem
                key={item.id}
                icon={item.icon}
                label={item.label}
                active={activeNav === item.id}
                badge={item.id === "inbox" && unreadCount > 0 ? unreadCount : undefined}
                onClick={() => {
                  if (item.id === "search") {
                    useWorkspaceStore.getState().toggleCommandPalette();
                  } else {
                    router.push(`/${workspaceId}/${item.id}`);
                  }
                }}
              />
            ))}
          </div>
        </div>

        {/* Favorites */}
        {favorites.length > 0 && (
          <div className="sb-section">
            <div className="sb-section-title">
              <span>Favorites</span>
            </div>
            <div className="sb-tree">
              {favorites.map((page) => (
                <button
                  key={page.id}
                  className="sb-item"
                  data-active={pathname === `/${workspaceId}/pages/${page.id}` || undefined}
                  onClick={() => router.push(`/${workspaceId}/pages/${page.id}`)}
                >
                  <span className="sb-emoji">{page.icon_emoji || "📄"}</span>
                  <span className="sb-label">{page.title}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Workspace section (secondary nav) */}
        <div className="sb-section">
          <div className="sb-section-title">
            <span>Workspace</span>
          </div>
          <div className="sb-nav">
            {secondaryNav.map((item) => (
              <SidebarItem
                key={item.id}
                icon={item.icon}
                label={item.label}
                active={activeNav === item.id}
                onClick={() => router.push(`/${workspaceId}/${item.id}`)}
              />
            ))}
          </div>
        </div>

        {/* Pages tree */}
        <div className="sb-section">
          <div className="sb-section-title">
            <span>Pages</span>
            <button onClick={() => router.push(`/${workspaceId}/pages/new`)}>
              <Plus size={14} />
            </button>
          </div>
          <div className="sb-tree">
            {topLevel.map((page) => (
              <PageTreeNode key={page.id} item={page} workspaceId={workspaceId} />
            ))}
          </div>
        </div>
      </div>

      {/* Bottom: settings, trash, user */}
      <div className="sb-bottom">
        <SidebarItem
          icon={Settings}
          label="Settings"
          active={activeNav === "settings"}
          onClick={() => router.push(`/${workspaceId}/settings`)}
        />
        <SidebarItem
          icon={Trash2}
          label="Trash"
          active={activeNav === "trash"}
          onClick={() => router.push(`/${workspaceId}/trash`)}
        />

        <div style={{ position: "relative" }}>
          <button
            className="sb-user"
            onClick={() => setUserMenuOpen(!userMenuOpen)}
            style={{ width: "100%", cursor: "pointer" }}
          >
            <div
              className="avatar"
              style={{ background: user?.avatar_color || "var(--u-1)" }}
            >
              {user?.display_name?.split(" ").map((n) => n[0]).join("").slice(0, 2) || "?"}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="u-name">{user?.display_name || "User"}</div>
              <div className="sync-line">
                <span className="sync-dot synced" />
                <span>Synced</span>
              </div>
            </div>
            <ChevronDown size={12} style={{ color: "var(--text-tertiary)", flexShrink: 0 }} />
          </button>

          {userMenuOpen && (
            <>
              <div
                style={{ position: "fixed", inset: 0, zIndex: 50 }}
                onClick={() => setUserMenuOpen(false)}
              />
              <div
                style={{
                  position: "absolute",
                  bottom: "100%",
                  left: 8,
                  right: 8,
                  zIndex: 51,
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "var(--r-md)",
                  boxShadow: "var(--shadow-lg)",
                  padding: "4px",
                  marginBottom: 4,
                }}
              >
                <div
                  style={{
                    padding: "8px 10px",
                    fontSize: "12px",
                    color: "var(--text-tertiary)",
                    borderBottom: "1px solid var(--border-subtle)",
                    marginBottom: 4,
                  }}
                >
                  {user?.email}
                </div>
                <button
                  className="sb-item"
                  style={{ padding: "6px 10px", fontSize: "12.5px", width: "100%" }}
                  onClick={() => { setUserMenuOpen(false); router.push(`/${workspaceId}/settings`); }}
                >
                  <Settings size={13} />
                  <span className="sb-label">Settings</span>
                </button>
                <button
                  className="sb-item"
                  style={{ padding: "6px 10px", fontSize: "12.5px", width: "100%" }}
                  onClick={() => { setUserMenuOpen(false); router.push("/workspaces"); }}
                >
                  <Home size={13} />
                  <span className="sb-label">Switch workspace</span>
                </button>
                <button
                  className="sb-item"
                  style={{ padding: "6px 10px", fontSize: "12.5px", width: "100%", color: "var(--destructive)" }}
                  onClick={async () => {
                    setUserMenuOpen(false);
                    await logout();
                    router.replace("/login");
                  }}
                >
                  <LogOut size={13} />
                  <span className="sb-label">Log out</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
