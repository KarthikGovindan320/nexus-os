"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { isMockMode } from "@/lib/mock";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.includes("@")) return;
    setLoading(true);
    try {
      await api.post("/api/v1/auth/forgot-password", { email });
    } catch {
      // always show success to prevent email enumeration
    } finally {
      setLoading(false);
      setSent(true);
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
      {sent ? (
        <>
          <h1 className="font-heading" style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em", margin: 0 }}>
            Check your inbox.
          </h1>
          <p style={{ fontSize: "13.5px", color: "var(--text-secondary)", margin: "0 0 6px" }}>
            If an account exists for <strong style={{ color: "var(--text-primary)" }}>{email}</strong>, we sent reset instructions.
          </p>
          {isMockMode && (
            <Link
              href="/reset-password?token=mock-reset-token"
              className="auth-submit text-center no-underline"
              style={{ textDecoration: "none" }}
            >
              Open reset link &rarr;
            </Link>
          )}
          <Link href="/login" className="auth-secondary">
            Back to sign in
          </Link>
        </>
      ) : (
        <>
          <h1 className="font-heading" style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em", margin: 0 }}>
            Reset password.
          </h1>
          <p style={{ fontSize: "13.5px", color: "var(--text-secondary)", margin: "0 0 6px" }}>
            We&apos;ll send a link to your email.
          </p>
          <label className="flex flex-col gap-1">
            <span style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)" }}>
              Email address
            </span>
            <input
              className="auth-input"
              type="email"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </label>
          <button type="submit" disabled={loading} className="auth-submit">
            {loading ? <span className="auth-spinner" /> : "Send reset link"}
          </button>
          <Link href="/login" className="auth-secondary">
            &larr; Back to sign in
          </Link>
        </>
      )}
    </form>
  );
}
