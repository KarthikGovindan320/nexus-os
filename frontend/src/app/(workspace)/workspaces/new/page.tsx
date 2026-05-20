"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useAuthStore } from "@/stores/auth";
import { useWorkspaceStore } from "@/stores/workspace";
import { api, ApiError } from "@/lib/api";

const EMOJI_OPTIONS = ["🚀", "💼", "🏠", "📚", "🎯", "⚡", "🌱", "🔬", "🎨", "🛠️", "📊", "🧩"];

export default function NewWorkspacePage() {
  const router = useRouter();
  const { isAuthenticated } = useAuthStore();
  const { fetchWorkspaces } = useWorkspaceStore();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState("🚀");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);

    if (!name.trim()) {
      setErr("Workspace name is required.");
      return;
    }

    setLoading(true);
    try {
      const ws = await api.post<{ id: string; slug: string }>(
        "/api/v1/workspaces",
        {
          name: name.trim(),
          description: description.trim() || null,
          icon_emoji: icon,
        },
      );
      await fetchWorkspaces();
      router.replace(`/${ws.slug || ws.id}/home`);
    } catch (error) {
      if (error instanceof ApiError) {
        setErr(error.message || "Failed to create workspace.");
      } else {
        setErr("Something went wrong. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  if (!isAuthenticated) {
    return null;
  }

  return (
    <div
      className="flex min-h-screen flex-col items-center"
      style={{ background: "var(--bg-base)", padding: "56px 24px 40px" }}
    >
      <div className="w-full max-w-[480px]">
        <button
          onClick={() => router.back()}
          className="flex items-center gap-1.5 mb-8 transition-colors"
          style={{ fontSize: "13.5px", color: "var(--text-secondary)" }}
          onMouseEnter={(e) => { e.currentTarget.style.color = "var(--text-primary)"; }}
          onMouseLeave={(e) => { e.currentTarget.style.color = "var(--text-secondary)"; }}
        >
          <ArrowLeft size={14} />
          <span>Back</span>
        </button>

        <form
          onSubmit={submit}
          className="flex flex-col"
          style={{
            background: "var(--bg-surface)",
            border: "1px solid var(--border-subtle)",
            borderRadius: "var(--r-lg)",
            padding: "30px 28px",
            boxShadow: "var(--shadow-lg)",
            gap: 14,
          }}
        >
          <h1
            className="font-heading"
            style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em", margin: 0 }}
          >
            Create a workspace
          </h1>
          <p style={{ fontSize: "13.5px", color: "var(--text-secondary)", margin: "0 0 6px" }}>
            A shared home for your pages, tasks, and team.
          </p>

          {/* Icon picker */}
          <div className="flex flex-col gap-1">
            <span style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)" }}>
              Icon
            </span>
            <div className="flex flex-wrap gap-1.5">
              {EMOJI_OPTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => setIcon(emoji)}
                  className="grid place-items-center rounded-lg transition-all"
                  style={{
                    width: 38,
                    height: 38,
                    fontSize: 18,
                    background: icon === emoji ? "var(--bg-overlay)" : "transparent",
                    border: icon === emoji ? "1px solid var(--border-interactive)" : "1px solid transparent",
                    transform: icon === emoji ? "scale(1.1)" : "none",
                  }}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          {/* Name */}
          <label className="flex flex-col gap-1">
            <span style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)" }}>
              Workspace name
            </span>
            <input
              className="auth-input"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. My Team, Personal, Acme Corp"
              maxLength={100}
            />
          </label>

          {/* Description */}
          <label className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between">
              <span style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)" }}>
                Description
              </span>
              <span style={{ fontSize: "11.5px", color: "var(--text-secondary)" }}>Optional</span>
            </div>
            <input
              className="auth-input"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What is this workspace for?"
              maxLength={300}
            />
          </label>

          {err && (
            <div
              style={{
                background: "hsla(0 65% 55% / 0.1)",
                border: "1px solid hsla(0 65% 55% / 0.3)",
                color: "hsl(0 65% 70%)",
                fontSize: 13,
                padding: "8px 12px",
                borderRadius: "var(--r-sm)",
              }}
            >
              {err}
            </div>
          )}

          <button type="submit" disabled={loading} className="auth-submit" style={{ marginTop: 4 }}>
            {loading ? <span className="auth-spinner" /> : "Create workspace"}
          </button>
        </form>
      </div>
    </div>
  );
}
