"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { useAuthStore } from "@/stores/auth";
import { useWorkspaceStore, type Workspace } from "@/stores/workspace";

function WorkspaceCard({ ws, onClick }: { ws: Workspace; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-4 rounded-[var(--r-md)] p-4 text-left transition-all"
      style={{
        background: "var(--bg-surface)",
        border: "1px solid var(--border-subtle)",
        width: "100%",
      }}
      onMouseEnter={(e) => { e.currentTarget.style.borderColor = "var(--border-interactive)"; e.currentTarget.style.transform = "translateY(-1px)"; }}
      onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--border-subtle)"; e.currentTarget.style.transform = "none"; }}
    >
      <div
        className="ws-logo"
        style={{
          width: 44,
          height: 44,
          fontSize: 18,
          borderRadius: 11,
          background: "linear-gradient(135deg, var(--accent), hsl(280 80% 60%))",
        }}
      >
        {ws.icon_emoji || ws.name.charAt(0)}
      </div>
      <div className="flex-1 min-w-0">
        <div className="font-heading" style={{ fontWeight: 600, fontSize: 15 }}>
          {ws.name}
        </div>
        {ws.description && (
          <div style={{ fontSize: "12.5px", color: "var(--text-secondary)", marginTop: 2 }}>
            {ws.description}
          </div>
        )}
      </div>
    </button>
  );
}

export default function WorkspacesPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading, fetchUser } = useAuthStore();
  const { workspaces, fetchWorkspaces } = useWorkspaceStore();

  useEffect(() => { fetchUser(); }, [fetchUser]);
  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.replace("/login");
  }, [isLoading, isAuthenticated, router]);
  useEffect(() => {
    if (isAuthenticated) fetchWorkspaces();
  }, [isAuthenticated, fetchWorkspaces]);

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center" style={{ background: "var(--bg-base)" }}>
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center" style={{ background: "var(--bg-base)", padding: "56px 24px 40px" }}>
      <div className="w-full max-w-[480px]">
        <div className="flex items-center justify-center gap-2.5 mb-10">
          <div
            className="ws-logo"
            style={{ width: 36, height: 36, fontSize: 18, borderRadius: 9 }}
          >
            N
          </div>
          <span className="font-heading" style={{ fontWeight: 600, fontSize: 17, letterSpacing: "-0.01em" }}>NexusOS</span>
        </div>

        <h1 className="font-heading text-center" style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em", marginBottom: 4 }}>
          Your workspaces
        </h1>
        <p className="text-center" style={{ fontSize: "13.5px", color: "var(--text-secondary)", marginBottom: 28 }}>
          Select a workspace or create a new one.
        </p>

        <div className="flex flex-col gap-3">
          {workspaces.map((ws) => (
            <WorkspaceCard
              key={ws.id}
              ws={ws}
              onClick={() => router.push(`/${ws.slug || ws.id}/home`)}
            />
          ))}

          <button
            onClick={() => router.push("/workspaces/new")}
            className="flex items-center justify-center gap-2 rounded-[var(--r-md)] p-4 transition-colors"
            style={{
              border: "1px dashed var(--border-interactive)",
              color: "var(--text-secondary)",
              fontSize: 13.5,
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = "var(--bg-surface)"; e.currentTarget.style.color = "var(--text-primary)"; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = "var(--text-secondary)"; }}
          >
            <Plus size={16} />
            <span>Create workspace</span>
          </button>
        </div>
      </div>
    </div>
  );
}
