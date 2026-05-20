"use client";

import { useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuthStore } from "@/stores/auth";
import { useWorkspaceStore } from "@/stores/workspace";
import { Sidebar } from "@/components/workspace/sidebar";
import { Topbar } from "@/components/workspace/topbar";
import { AiPanel } from "@/components/workspace/ai-panel";
import { CommandPalette } from "@/components/workspace/command-palette";
import { UndoToasts } from "@/components/workspace/undo-toast";

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const params = useParams();
  const workspaceId = params.workspaceId as string;

  const { isAuthenticated, isLoading, user, fetchUser } = useAuthStore();
  const { fetchWorkspaces, workspaces, current, setCurrentWorkspace, fetchPageTree, fetchMembers, fetchUnreadCount } = useWorkspaceStore();
  const initializedWs = useRef<string | null>(null);

  useEffect(() => {
    if (!user) fetchUser();
  }, [user, fetchUser]);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/login");
    }
  }, [isLoading, isAuthenticated, router]);

  useEffect(() => {
    if (isAuthenticated && workspaces.length === 0) {
      fetchWorkspaces();
    }
  }, [isAuthenticated, workspaces.length, fetchWorkspaces]);

  useEffect(() => {
    if (!workspaceId || workspaces.length === 0) return;
    const ws = workspaces.find((w) => w.id === workspaceId || w.slug === workspaceId);
    if (!ws) return;
    if (current?.id !== ws.id) setCurrentWorkspace(ws);
    if (initializedWs.current !== ws.id) {
      initializedWs.current = ws.id;
      fetchPageTree(ws.id);
      fetchMembers(ws.id);
      fetchUnreadCount(ws.id);
    }
  }, [workspaceId, workspaces, current, setCurrentWorkspace, fetchPageTree, fetchMembers, fetchUnreadCount]);

  if (isLoading && !user) {
    return (
      <div className="flex h-screen items-center justify-center" style={{ background: "var(--bg-base)" }}>
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="shell">
      <Sidebar />
      <main className="main">
        <Topbar />
        <div className="content">
          {children}
        </div>
      </main>
      <AiPanel />
      <CommandPalette />
      <UndoToasts />
    </div>
  );
}
