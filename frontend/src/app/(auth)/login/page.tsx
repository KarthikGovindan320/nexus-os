"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Eye, EyeOff, Sparkles } from "lucide-react";
import { useAuthStore } from "@/stores/auth";
import { ApiError } from "@/lib/api";
import { isMockMode } from "@/lib/mock";
import { DEMO_CREDENTIALS } from "@/lib/mock/data";

export default function LoginPage() {
  const router = useRouter();
  const login = useAuthStore((s) => s.login);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const launchDemo = async () => {
    setErr(null);
    setDemoLoading(true);
    try {
      await login(DEMO_CREDENTIALS.email, DEMO_CREDENTIALS.password);
      router.replace(`/${DEMO_CREDENTIALS.workspaceSlug}/home`);
    } catch {
      setErr("Could not launch demo workspace. Please try again.");
    } finally {
      setDemoLoading(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);

    if (!email.trim()) {
      setErr("Enter your email or username.");
      return;
    }
    if (password.length < 1) {
      setErr("Enter your password.");
      return;
    }

    setLoading(true);
    try {
      await login(email, password);
      router.replace("/workspaces");
    } catch (error) {
      if (error instanceof ApiError) {
        setErr(error.message || "Incorrect email or password. Please try again.");
      } else {
        setErr("Something went wrong. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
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
        Welcome back.
      </h1>
      <p style={{ fontSize: "13.5px", color: "var(--text-secondary)", margin: "0 0 6px" }}>
        Sign in to your workspace.
      </p>

      {isMockMode && (
        <div
          className="flex flex-col gap-2.5"
          style={{
            background: "var(--accent-dim)",
            border: "1px solid hsla(250 80% 65% / 0.35)",
            borderRadius: "var(--r-md)",
            padding: "12px 14px",
            marginBottom: 4,
          }}
        >
          <button
            type="button"
            onClick={launchDemo}
            disabled={demoLoading || loading}
            className="auth-submit flex items-center justify-center gap-2"
            style={{ margin: 0 }}
          >
            {demoLoading ? (
              <span className="auth-spinner" />
            ) : (
              <>
                <Sparkles size={15} />
                <span>Try Live Demo</span>
              </>
            )}
          </button>
          <div
            style={{
              fontSize: "11.5px",
              color: "var(--text-secondary)",
              textAlign: "center",
              lineHeight: 1.45,
            }}
          >
            Explore the seeded <strong>Acme Engineering</strong> workspace instantly, or sign in with{" "}
            <code style={{ color: "var(--text-primary)" }}>{DEMO_CREDENTIALS.email}</code> /{" "}
            <code style={{ color: "var(--text-primary)" }}>{DEMO_CREDENTIALS.password}</code>
          </div>
        </div>
      )}

      {/* Email or Username */}
      <label className="flex flex-col gap-1">
        <span style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)" }}>
          Email or Username
        </span>
        <input
          type="text"
          autoFocus
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com or username"
          className="auth-input"
        />
      </label>

      {/* Password */}
      <label className="flex flex-col gap-1">
        <div className="flex items-baseline justify-between">
          <span style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)" }}>
            Password
          </span>
          <Link
            href="/forgot-password"
            style={{ color: "var(--accent)", fontSize: 12 }}
            className="hover:underline"
          >
            Forgot password?
          </Link>
        </div>
        <div className="relative flex items-center">
          <input
            type={showPw ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="&#8226;&#8226;&#8226;&#8226;&#8226;&#8226;&#8226;&#8226;&#8226;"
            className="auth-input"
          />
          <button
            type="button"
            className="absolute right-2 flex items-center rounded px-1.5 py-1 transition-colors"
            style={{ color: "var(--text-secondary)" }}
            onClick={() => setShowPw((s) => !s)}
            aria-label={showPw ? "Hide password" : "Show password"}
          >
            {showPw ? <EyeOff size={14} /> : <Eye size={14} />}
            <span style={{ fontSize: "11.5px", marginLeft: 4 }}>{showPw ? "Hide" : "Show"}</span>
          </button>
        </div>
      </label>

      {/* Error */}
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

      {/* Submit */}
      <button
        type="submit"
        disabled={loading}
        className="auth-submit"
      >
        {loading ? <span className="auth-spinner" /> : "Sign in"}
      </button>

      {/* Divider */}
      <div className="auth-divider">
        <span>or</span>
      </div>

      {/* Switch to register */}
      <Link href="/register" className="auth-secondary">
        Don&apos;t have an account? <strong>Create one &rarr;</strong>
      </Link>
    </form>
  );
}
