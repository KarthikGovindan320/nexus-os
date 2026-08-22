"use client";

import { useState, useEffect, useMemo, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuthStore } from "@/stores/auth";
import { api, ApiError } from "@/lib/api";

function useUsernameCheck(username: string) {
  const [status, setStatus] = useState<{
    checking?: boolean;
    ok?: boolean;
    msg?: string;
  } | null>(null);

  useEffect(() => {
    if (!username) {
      setStatus(null);
      return;
    }
    if (!/^[a-z0-9_]{3,30}$/.test(username)) {
      setStatus({ ok: false, msg: "Lowercase, 3–30 chars, letters/numbers/_ only" });
      return;
    }
    setStatus({ checking: true });
    let cancelled = false;
    const t = setTimeout(() => {
      api
        .get<{ available: boolean }>("/api/v1/auth/check-username", { username })
        .then((res) => {
          if (cancelled) return;
          setStatus(
            res.available
              ? { ok: true, msg: "Available" }
              : { ok: false, msg: "Already taken" },
          );
        })
        .catch(() => {
          if (cancelled) return;
          setStatus({ ok: false, msg: "Could not verify availability" });
        });
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [username]);

  return status;
}

function getPasswordStrength(password: string) {
  if (!password) return { score: 0, label: "" };
  let s = 0;
  if (password.length >= 8) s++;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) s++;
  if (/\d/.test(password)) s++;
  if (/[^A-Za-z0-9]/.test(password)) s++;
  return { score: s, label: ["Too weak", "Weak", "Fair", "Good", "Strong"][s] };
}

const strengthColors: Record<number, string> = {
  1: "var(--destructive)",
  2: "hsl(20 80% 55%)",
  3: "hsl(38 85% 55%)",
  4: "var(--success)",
};

const strengthLabelColors: Record<number, string> = {
  1: "var(--destructive)",
  2: "hsl(20 80% 65%)",
  3: "hsl(38 85% 70%)",
  4: "hsl(142 50% 65%)",
};

export default function RegisterPage() {
  const router = useRouter();
  const register = useAuthStore((s) => s.register);

  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [agree, setAgree] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const usernameStatus = useUsernameCheck(username);
  const strength = useMemo(() => getPasswordStrength(password), [password]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);

    if (!name.trim()) { setErr("Enter your name."); return; }
    if (!usernameStatus?.ok) { setErr("Pick an available username."); return; }
    if (!email.includes("@")) { setErr("Enter a valid email."); return; }
    if (password.length < 8 || strength.score < 3) { setErr("Use at least 8 chars with upper, lower, digit, and symbol."); return; }
    if (password !== confirm) { setErr("Passwords don't match."); return; }
    if (!agree) { setErr("You must accept the Terms and Privacy Policy."); return; }

    setLoading(true);
    try {
      await register(email, username, name, password);
      router.replace("/welcome");
    } catch (error) {
      if (error instanceof ApiError) {
        setErr(error.message || "Registration failed. Please try again.");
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
        Create your account.
      </h1>
      <p style={{ fontSize: "13.5px", color: "var(--text-secondary)", margin: "0 0 6px" }}>
        Get started with NexusOS.
      </p>

      {/* Full name */}
      <label className="flex flex-col gap-1">
        <span style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)" }}>Full name</span>
        <input className="auth-input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
      </label>

      {/* Username */}
      <label className="flex flex-col gap-1">
        <div className="flex items-baseline justify-between">
          <span style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)" }}>Username</span>
          {usernameStatus?.checking ? (
            <span style={{ fontSize: "11.5px", color: "var(--text-secondary)" }}>Checking&hellip;</span>
          ) : usernameStatus?.ok ? (
            <span style={{ fontSize: "11.5px", color: "var(--success)" }}>&check; {usernameStatus.msg}</span>
          ) : usernameStatus && username ? (
            <span style={{ fontSize: "11.5px", color: "var(--destructive)" }}>&cross; {usernameStatus.msg}</span>
          ) : null}
        </div>
        <input
          className="auth-input"
          value={username}
          onChange={(e) => setUsername(e.target.value.toLowerCase())}
          placeholder="yourhandle"
          maxLength={30}
        />
      </label>

      {/* Email */}
      <label className="flex flex-col gap-1">
        <span style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)" }}>Email</span>
        <input className="auth-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
      </label>

      {/* Password */}
      <label className="flex flex-col gap-1">
        <span style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)" }}>Password</span>
        <input className="auth-input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" />
        {password && (
          <div className="flex items-center gap-2" style={{ marginTop: 6 }}>
            <div className="flex flex-1 gap-[3px]">
              {[1, 2, 3, 4].map((i) => (
                <span
                  key={i}
                  className="flex-1 rounded-sm"
                  style={{
                    height: 3,
                    background: strength.score >= i ? strengthColors[strength.score] : "var(--bg-overlay)",
                    transition: "background var(--t-fast)",
                  }}
                />
              ))}
            </div>
            <span
              style={{
                fontSize: "11.5px",
                minWidth: 56,
                textAlign: "right",
                color: strengthLabelColors[strength.score] || "var(--text-secondary)",
              }}
            >
              {strength.label}
            </span>
          </div>
        )}
      </label>

      {/* Confirm password */}
      <label className="flex flex-col gap-1">
        <span style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)" }}>Confirm password</span>
        <input className="auth-input" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        {confirm && password !== confirm && (
          <span style={{ fontSize: "11.5px", color: "var(--destructive)" }}>Passwords don&apos;t match</span>
        )}
      </label>

      {/* Terms checkbox */}
      <label
        className="flex cursor-pointer items-start gap-2"
        style={{ fontSize: "12.5px", color: "var(--text-secondary)", padding: "4px 0" }}
      >
        <input
          type="checkbox"
          checked={agree}
          onChange={(e) => setAgree(e.target.checked)}
          className="auth-checkbox"
        />
        <span>
          I agree to the{" "}
          <a href="#" style={{ color: "var(--accent)", textDecoration: "underline" }}>Terms of Service</a>
          {" "}and{" "}
          <a href="#" style={{ color: "var(--accent)", textDecoration: "underline" }}>Privacy Policy</a>.
        </span>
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
      <button type="submit" disabled={loading} className="auth-submit">
        {loading ? <span className="auth-spinner" /> : "Create account"}
      </button>

      {/* Switch to login */}
      <Link href="/login" className="auth-secondary">
        Already have an account? <strong>Sign in &rarr;</strong>
      </Link>
    </form>
  );
}
