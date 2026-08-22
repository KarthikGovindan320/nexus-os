"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Plus, Inbox } from "lucide-react";
import { useAuthStore } from "@/stores/auth";

export default function WelcomePage() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const isLoading = useAuthStore((s) => s.isLoading);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const fetchUser = useAuthStore((s) => s.fetchUser);

  useEffect(() => {
    fetchUser();
  }, [fetchUser]);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/login");
    }
  }, [isLoading, isAuthenticated, router]);

  if (isLoading || !isAuthenticated) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      </div>
    );
  }

  const displayName = user?.display_name || "there";

  return (
    <div
      className="flex flex-col"
      style={{
        background: "var(--bg-surface)",
        border: "1px solid var(--border-subtle)",
        borderRadius: "var(--r-lg)",
        padding: "30px 28px",
        boxShadow: "var(--shadow-lg)",
        gap: 14,
        maxWidth: 520,
        alignSelf: "center",
        width: "100%",
      }}
    >
      <h1 className="font-heading" style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em", margin: 0 }}>
        Welcome, {displayName.split(" ")[0]}.
      </h1>
      <p style={{ fontSize: "13.5px", color: "var(--text-secondary)", margin: "0 0 6px" }}>
        Two ways to get started. You can always change this later.
      </p>

      <div className="flex flex-col gap-2.5" style={{ marginTop: 8 }}>
        {/* Create workspace */}
        <button
          className="flex items-center gap-4 rounded-[var(--r-md)] p-4 text-left transition-colors"
          style={{ background: "var(--bg-overlay)", border: "1px solid var(--border-subtle)" }}
          onClick={() => router.push("/workspaces/new")}
          onMouseEnter={(e) => { e.currentTarget.style.borderColor = "var(--border-interactive)"; e.currentTarget.style.background = "var(--bg-hover)"; }}
          onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--border-subtle)"; e.currentTarget.style.background = "var(--bg-overlay)"; }}
        >
          <div
            className="grid flex-shrink-0 place-items-center rounded-xl text-white"
            style={{
              width: 44,
              height: 44,
              background: "linear-gradient(135deg, var(--accent), hsl(280 80% 60%))",
            }}
          >
            <Plus size={20} />
          </div>
          <div>
            <div className="font-heading" style={{ fontWeight: 600, fontSize: 14 }}>
              Create a workspace
            </div>
            <div style={{ fontSize: "12.5px", color: "var(--text-secondary)", marginTop: 2 }}>
              A new shared home for your pages, tasks, and team.
            </div>
          </div>
        </button>

        {/* Wait for invitation */}
        <button
          className="flex items-center gap-4 rounded-[var(--r-md)] p-4 text-left transition-colors"
          style={{ background: "var(--bg-overlay)", border: "1px solid var(--border-subtle)" }}
          onClick={() => router.push("/workspaces")}
          onMouseEnter={(e) => { e.currentTarget.style.borderColor = "var(--border-interactive)"; e.currentTarget.style.background = "var(--bg-hover)"; }}
          onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--border-subtle)"; e.currentTarget.style.background = "var(--bg-overlay)"; }}
        >
          <div
            className="grid flex-shrink-0 place-items-center rounded-xl text-white"
            style={{
              width: 44,
              height: 44,
              background: "linear-gradient(135deg, hsl(160 60% 45%), hsl(190 60% 50%))",
            }}
          >
            <Inbox size={20} />
          </div>
          <div>
            <div className="font-heading" style={{ fontWeight: 600, fontSize: 14 }}>
              Wait for an invitation
            </div>
            <div style={{ fontSize: "12.5px", color: "var(--text-secondary)", marginTop: 2 }}>
              Skip for now. We&apos;ll show invitations in your inbox when they arrive.
            </div>
          </div>
        </button>
      </div>
    </div>
  );
}
