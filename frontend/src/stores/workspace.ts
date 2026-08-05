import { create } from "zustand";
import { api } from "@/lib/api";

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  icon_emoji: string | null;
  description: string | null;
  owner_id: string;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceMember {
  user_id: string;
  display_name: string;
  username: string;
  avatar_url: string | null;
  avatar_color: string;
  role: "owner" | "editor" | "viewer";
}

export interface PageTreeItem {
  id: string;
  title: string;
  icon_emoji: string | null;
  parent_page_id: string | null;
  sort_order: number;
  is_favorited: boolean;
  children: PageTreeItem[];
}

interface WorkspaceState {
  workspaces: Workspace[];
  current: Workspace | null;
  members: WorkspaceMember[];
  pageTree: PageTreeItem[];
  sidebarCollapsed: boolean;
  aiPanelOpen: boolean;
  commandPaletteOpen: boolean;
  unreadCount: number;

  fetchWorkspaces: () => Promise<void>;
  setCurrentWorkspace: (ws: Workspace) => void;
  fetchMembers: (workspaceId: string) => Promise<void>;
  fetchPageTree: (workspaceId: string) => Promise<void>;
  fetchUnreadCount: (workspaceId: string) => Promise<void>;
  toggleSidebar: () => void;
  toggleAiPanel: () => void;
  toggleCommandPalette: () => void;
  reset: () => void;
}

let _fetchingWorkspaces = false;

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  workspaces: [],
  current: null,
  members: [],
  pageTree: [],
  sidebarCollapsed: false,
  aiPanelOpen: false,
  commandPaletteOpen: false,
  unreadCount: 0,

  fetchWorkspaces: async () => {
    if (_fetchingWorkspaces) return;
    _fetchingWorkspaces = true;
    try {
      const data = await api.get<Workspace[]>("/api/v1/workspaces");
      set({ workspaces: data });
    } finally {
      _fetchingWorkspaces = false;
    }
  },

  setCurrentWorkspace: (ws) => set({ current: ws }),

  fetchMembers: async (workspaceId) => {
    const data = await api.get<WorkspaceMember[]>(`/api/v1/workspaces/${workspaceId}/members`);
    set({ members: data });
  },

  fetchPageTree: async (workspaceId) => {
    const data = await api.get<PageTreeItem[]>(`/api/v1/workspaces/${workspaceId}/pages/tree`);
    set({ pageTree: data });
  },

  fetchUnreadCount: async (workspaceId) => {
    try {
      const res = await api.get<{ data: { is_read: boolean }[] } | { is_read: boolean }[]>(
        `/api/v1/workspaces/${workspaceId}/notifications`,
      );
      const items = Array.isArray(res) ? res : res?.data || [];
      set({ unreadCount: items.filter((n) => !n.is_read).length });
    } catch {
      set({ unreadCount: 0 });
    }
  },

  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  toggleAiPanel: () => set((s) => ({ aiPanelOpen: !s.aiPanelOpen })),
  toggleCommandPalette: () => set((s) => ({ commandPaletteOpen: !s.commandPaletteOpen })),
  reset: () =>
    set({
      workspaces: [],
      current: null,
      members: [],
      pageTree: [],
      unreadCount: 0,
      aiPanelOpen: false,
      commandPaletteOpen: false,
    }),
}));
