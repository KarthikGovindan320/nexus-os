"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { api, ApiError } from "@/lib/api";

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = (searchParams.get("token") || "").trim();

  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!token) {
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
        }}
      >
        <h1 className="font-heading" style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em", margin: 0 }}>
          Invalid reset link.
        </h1>
        <p style={{ fontSize: "13.5px", color: "var(--text-secondary)", margin: "0 0 6px" }}>
          This password reset link is missing a valid token or has expired. Please request a new one.
        </p>
        <Link href="/forgot-password" className="auth-submit text-center no-underline" style={{ textDecoration: "none" }}>
          Request a new reset link
        </Link>
        <Link href="/login" className="auth-secondary">
          Back to sign in
        </Link>
      </div>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!token) { setErr("Invalid or missing reset token."); return; }
    if (pw.length < 8) { setErr("Use at least 8 characters."); return; }
    if (pw !== confirm) { setErr("Passwords don't match."); return; }

    setLoading(true);
    try {
      await api.post("/api/v1/auth/reset-password", { token, new_password: pw });
      router.replace("/login");
    } catch (error) {
      if (error instanceof ApiError) {
        setErr(error.message || "Reset failed. The link may have expired.");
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
      <h1 className="font-heading" style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em", margin: 0 }}>
        Set a new password.
      </h1>
      <p style={{ fontSize: "13.5px", color: "var(--text-secondary)", margin: "0 0 6px" }}>
        Choose something strong — you&apos;ll be signed out of other devices.
      </p>

      <label className="flex flex-col gap-1">
        <span style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)" }}>New password</span>
        <input className="auth-input" type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} />
      </label>

      <label className="flex flex-col gap-1">
        <span style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)" }}>Confirm new password</span>
        <input className="auth-input" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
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

      <button type="submit" disabled={loading} className="auth-submit">
        {loading ? <span className="auth-spinner" /> : "Update password"}
      </button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-12">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
        </div>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
