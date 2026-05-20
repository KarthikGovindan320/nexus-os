"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useAuthStore } from "@/stores/auth";
import { useWorkspaceStore } from "@/stores/workspace";
import { api, ApiError } from "@/lib/api";

const tabs = [
  { id: "profile", label: "Profile" },
  { id: "security", label: "Security" },
  { id: "preferences", label: "Preferences" },
  { id: "general", label: "General" },
  { id: "members", label: "Members" },
  { id: "integrations", label: "Integrations" },
] as const;

type TabId = (typeof tabs)[number]["id"];

function SettingsInput({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1.5" style={{ marginBottom: 18 }}>
      <span style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)" }}>{label}</span>
      <input
        className="auth-input"
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
      />
    </label>
  );
}

function ProfileTab() {
  const user = useAuthStore((s) => s.user);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const [displayName, setDisplayName] = useState(user?.display_name || "");
  const [username, setUsername] = useState(user?.username || "");
  const [email] = useState(user?.email || "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    setSaved(false);
    try {
      await updateProfile({ display_name: displayName, username });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="flex items-center gap-5 mb-8">
        <div
          className="avatar xl"
          style={{ background: user?.avatar_color || "var(--u-1)" }}
        >
          {user?.display_name?.split(" ").map((n) => n[0]).join("").slice(0, 2) || "?"}
        </div>
        <div>
          <div className="font-heading" style={{ fontSize: 18, fontWeight: 600 }}>{user?.display_name}</div>
          <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>@{user?.username}</div>
        </div>
      </div>

      <SettingsInput label="Display name" value={displayName} onChange={setDisplayName} />
      <SettingsInput label="Username" value={username} onChange={setUsername} />
      <SettingsInput label="Email" value={email} onChange={() => {}} disabled />

      <button className="auth-submit" style={{ maxWidth: 160 }} onClick={handleSave} disabled={saving}>
        {saving ? <span className="auth-spinner" /> : saved ? "Saved!" : "Save changes"}
      </button>
    </div>
  );
}

function SecurityTab() {
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const handleChangePassword = async () => {
    setMsg(null);
    if (newPw.length < 8) { setMsg({ ok: false, text: "New password must be at least 8 characters." }); return; }
    if (newPw !== confirmPw) { setMsg({ ok: false, text: "Passwords don't match." }); return; }

    setSaving(true);
    try {
      await api.post("/api/v1/auth/change-password", {
        current_password: currentPw,
        new_password: newPw,
      });
      setMsg({ ok: true, text: "Password updated successfully." });
      setCurrentPw(""); setNewPw(""); setConfirmPw("");
    } catch (error) {
      if (error instanceof ApiError) {
        setMsg({ ok: false, text: error.message || "Failed to update password." });
      } else {
        setMsg({ ok: false, text: "Something went wrong." });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <h3 className="font-heading" style={{ fontSize: 16, fontWeight: 600, marginBottom: 18 }}>Change password</h3>
      <SettingsInput label="Current password" value={currentPw} onChange={setCurrentPw} type="password" />
      <SettingsInput label="New password" value={newPw} onChange={setNewPw} type="password" />
      <SettingsInput label="Confirm new password" value={confirmPw} onChange={setConfirmPw} type="password" />
      {msg && (
        <div style={{
          fontSize: 13,
          padding: "8px 12px",
          borderRadius: "var(--r-sm)",
          marginBottom: 14,
          background: msg.ok ? "hsla(142 50% 55% / 0.1)" : "hsla(0 65% 55% / 0.1)",
          border: `1px solid ${msg.ok ? "hsla(142 50% 55% / 0.3)" : "hsla(0 65% 55% / 0.3)"}`,
          color: msg.ok ? "hsl(142 50% 65%)" : "hsl(0 65% 70%)",
        }}>
          {msg.text}
        </div>
      )}
      <button className="auth-submit" style={{ maxWidth: 180 }} onClick={handleChangePassword} disabled={saving}>
        {saving ? <span className="auth-spinner" /> : "Update password"}
      </button>
    </div>
  );
}

function PreferencesTab() {
  const [theme, setTheme] = useState(() => {
    if (typeof window !== "undefined") {
      return document.documentElement.getAttribute("data-theme") || "dark";
    }
    return "dark";
  });

  const handleThemeChange = (newTheme: string) => {
    setTheme(newTheme);
    document.documentElement.setAttribute("data-theme", newTheme);
    localStorage.setItem("nexus-theme", newTheme);
  };

  return (
    <div>
      <h3 className="font-heading" style={{ fontSize: 16, fontWeight: 600, marginBottom: 18 }}>Appearance</h3>

      <div style={{ marginBottom: 24 }}>
        <span style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)", display: "block", marginBottom: 10 }}>
          Theme
        </span>
        <div className="flex gap-3">
          {[
            { id: "dark", label: "Dark", bg: "#111114", fg: "#e8e8ea" },
            { id: "light", label: "Light", bg: "#fafafa", fg: "#1a1a1e" },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => handleThemeChange(t.id)}
              className="flex flex-col items-center gap-2 rounded-[var(--r-lg)] p-3 transition-all"
              style={{
                width: 120,
                border: `2px solid ${theme === t.id ? "var(--accent)" : "var(--border-subtle)"}`,
                background: theme === t.id ? "var(--accent-dim)" : "transparent",
              }}
            >
              <div
                className="rounded-[var(--r-md)]"
                style={{
                  width: 80,
                  height: 50,
                  background: t.bg,
                  border: "1px solid var(--border-subtle)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <span style={{ color: t.fg, fontSize: 11, fontWeight: 500 }}>Aa</span>
              </div>
              <span style={{ fontSize: "12.5px", fontWeight: 500, color: theme === t.id ? "var(--accent)" : "var(--text-secondary)" }}>
                {t.label}
              </span>
            </button>
          ))}
        </div>
      </div>

      <h3 className="font-heading" style={{ fontSize: 16, fontWeight: 600, marginBottom: 18 }}>Notifications</h3>
      <div className="flex flex-col gap-3">
        {[
          { id: "email", label: "Email notifications", desc: "Get notified about mentions and updates" },
          { id: "desktop", label: "Desktop notifications", desc: "Show browser notifications for new activity" },
        ].map((pref) => (
          <label
            key={pref.id}
            className="flex items-center justify-between rounded-[var(--r-md)] p-3"
            style={{ background: "var(--bg-overlay)", border: "1px solid var(--border-subtle)", cursor: "pointer" }}
          >
            <div>
              <div style={{ fontSize: 14, fontWeight: 500 }}>{pref.label}</div>
              <div style={{ fontSize: "12.5px", color: "var(--text-secondary)", marginTop: 2 }}>{pref.desc}</div>
            </div>
            <input
              type="checkbox"
              defaultChecked
              className="auth-checkbox"
              style={{ width: 18, height: 18 }}
            />
          </label>
        ))}
      </div>
    </div>
  );
}

function GeneralTab() {
  const params = useParams();
  const router = useRouter();
  const workspaceId = params.workspaceId as string;
  const { current, fetchWorkspaces } = useWorkspaceStore();
  const [name, setName] = useState(current?.name || "");
  const [description, setDescription] = useState(current?.description || "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");

  const handleSave = async () => {
    setSaving(true);
    setSaved(false);
    try {
      await api.put(`/api/v1/workspaces/${workspaceId}`, {
        name: name.trim(),
        description: description.trim() || null,
      });
      await fetchWorkspaces();
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    try {
      await api.delete(`/api/v1/workspaces/${workspaceId}`);
      router.replace("/workspaces");
    } catch {
    }
  };

  return (
    <div>
      <h3 className="font-heading" style={{ fontSize: 16, fontWeight: 600, marginBottom: 18 }}>Workspace settings</h3>

      <SettingsInput label="Workspace name" value={name} onChange={setName} placeholder="My Workspace" />

      <label className="flex flex-col gap-1.5" style={{ marginBottom: 18 }}>
        <span style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)" }}>Description</span>
        <textarea
          className="auth-input"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What is this workspace for?"
          rows={3}
          style={{ resize: "vertical" }}
        />
      </label>

      <button className="auth-submit" style={{ maxWidth: 160, marginBottom: 40 }} onClick={handleSave} disabled={saving}>
        {saving ? <span className="auth-spinner" /> : saved ? "Saved!" : "Save changes"}
      </button>

      {/* Danger zone */}
      <div
        className="rounded-[var(--r-lg)] p-5"
        style={{ border: "1px solid hsla(0 65% 55% / 0.3)", background: "hsla(0 65% 55% / 0.05)" }}
      >
        <h3 className="font-heading" style={{ fontSize: 16, fontWeight: 600, marginBottom: 6, color: "hsl(0 65% 70%)" }}>
          Danger zone
        </h3>
        <p style={{ fontSize: "12.5px", color: "var(--text-secondary)", marginBottom: 14 }}>
          Archiving this workspace will hide it from all members. This action can be reversed by an admin.
        </p>
        {!showDeleteConfirm ? (
          <button
            className="rounded px-3 py-1.5 text-xs font-medium transition-colors"
            style={{
              background: "hsla(0 65% 55% / 0.1)",
              border: "1px solid hsla(0 65% 55% / 0.3)",
              color: "hsl(0 65% 70%)",
            }}
            onClick={() => setShowDeleteConfirm(true)}
          >
            Archive workspace
          </button>
        ) : (
          <div>
            <p style={{ fontSize: "12.5px", color: "var(--text-secondary)", marginBottom: 8 }}>
              Type <strong style={{ color: "var(--text-primary)" }}>{current?.name}</strong> to confirm:
            </p>
            <input
              className="auth-input"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder={current?.name}
              style={{ marginBottom: 10, maxWidth: 280 }}
            />
            <div className="flex gap-2">
              <button
                className="rounded px-3 py-1.5 text-xs font-medium"
                style={{
                  background: "hsl(0 65% 50%)",
                  color: "white",
                  opacity: deleteConfirmText === current?.name ? 1 : 0.4,
                }}
                disabled={deleteConfirmText !== current?.name}
                onClick={handleDelete}
              >
                Archive permanently
              </button>
              <button
                className="tb-btn"
                onClick={() => { setShowDeleteConfirm(false); setDeleteConfirmText(""); }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function MembersTab() {
  const params = useParams();
  const workspaceId = params.workspaceId as string;
  const { members, fetchMembers } = useWorkspaceStore();
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("editor");
  const [inviting, setInviting] = useState(false);
  const [inviteMsg, setInviteMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const handleInvite = async () => {
    if (!inviteEmail.includes("@")) return;
    setInviting(true);
    setInviteMsg(null);
    try {
      await api.post(`/api/v1/workspaces/${workspaceId}/invite`, {
        email: inviteEmail,
        role: inviteRole,
      });
      setInviteEmail("");
      setInviteMsg({ ok: true, text: "Invitation sent!" });
      fetchMembers(workspaceId);
      setTimeout(() => setInviteMsg(null), 3000);
    } catch (error) {
      if (error instanceof ApiError) {
        setInviteMsg({ ok: false, text: error.message || "Failed to invite." });
      } else {
        setInviteMsg({ ok: false, text: "Something went wrong." });
      }
    } finally {
      setInviting(false);
    }
  };

  return (
    <div>
      <h3 className="font-heading" style={{ fontSize: 16, fontWeight: 600, marginBottom: 18 }}>
        Members ({members.length})
      </h3>

      {/* Invite form */}
      <div
        className="flex items-end gap-2 mb-6 rounded-[var(--r-md)] p-3"
        style={{ background: "var(--bg-overlay)", border: "1px solid var(--border-subtle)" }}
      >
        <label className="flex flex-col gap-1" style={{ flex: 1 }}>
          <span style={{ fontSize: "11.5px", fontWeight: 500, color: "var(--text-secondary)" }}>Invite by email</span>
          <input
            className="auth-input"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            placeholder="colleague@example.com"
            onKeyDown={(e) => { if (e.key === "Enter") handleInvite(); }}
          />
        </label>
        <select
          value={inviteRole}
          onChange={(e) => setInviteRole(e.target.value)}
          style={{
            background: "var(--bg-surface)",
            border: "1px solid var(--border-subtle)",
            borderRadius: "var(--r-sm)",
            padding: "8px 10px",
            fontSize: "12.5px",
            color: "var(--text-primary)",
            fontFamily: "inherit",
            outline: "none",
          }}
        >
          <option value="editor">Editor</option>
          <option value="viewer">Viewer</option>
        </select>
        <button className="auth-submit" style={{ maxWidth: 90, margin: 0 }} onClick={handleInvite} disabled={inviting}>
          {inviting ? <span className="auth-spinner" /> : "Invite"}
        </button>
      </div>

      {inviteMsg && (
        <div style={{
          fontSize: 13,
          padding: "8px 12px",
          borderRadius: "var(--r-sm)",
          marginBottom: 14,
          background: inviteMsg.ok ? "hsla(142 50% 55% / 0.1)" : "hsla(0 65% 55% / 0.1)",
          border: `1px solid ${inviteMsg.ok ? "hsla(142 50% 55% / 0.3)" : "hsla(0 65% 55% / 0.3)"}`,
          color: inviteMsg.ok ? "hsl(142 50% 65%)" : "hsl(0 65% 70%)",
        }}>
          {inviteMsg.text}
        </div>
      )}

      <div className="flex flex-col gap-2">
        {members.map((m) => (
          <div
            key={m.user_id}
            className="flex items-center gap-3 rounded-[var(--r-md)] p-3"
            style={{ background: "var(--bg-overlay)", border: "1px solid var(--border-subtle)" }}
          >
            <div
              className="avatar"
              style={{ background: m.avatar_color || "var(--u-1)" }}
            >
              {m.display_name.split(" ").map((n) => n[0]).join("").slice(0, 2)}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 500 }}>{m.display_name}</div>
              <div style={{ fontSize: "12.5px", color: "var(--text-secondary)" }}>@{m.username}</div>
            </div>
            <span
              style={{
                fontSize: "11.5px",
                fontWeight: 500,
                textTransform: "capitalize",
                color: m.role === "owner" ? "var(--accent)" : "var(--text-secondary)",
                background: "var(--bg-surface)",
                padding: "2px 8px",
                borderRadius: "var(--r-sm)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              {m.role}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function IntegrationsTab() {
  const params = useParams();
  const workspaceId = params.workspaceId as string;
  const searchParams = useSearchParams();
  const [gcalStatus, setGcalStatus] = useState<{ configured: boolean; connected: boolean } | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [justConnected, setJustConnected] = useState(false);

  const fetchGcalStatus = useCallback(async () => {
    try {
      const data = await api.get<{ configured: boolean; connected: boolean }>(
        `/api/v1/workspaces/${workspaceId}/google-calendar/status`,
      );
      setGcalStatus(data);
    } catch {
      setGcalStatus({ configured: false, connected: false });
    }
  }, [workspaceId]);

  useEffect(() => {
    fetchGcalStatus();
  }, [fetchGcalStatus]);

  useEffect(() => {
    if (searchParams.get("gcal") === "connected") {
      setJustConnected(true);
      fetchGcalStatus();
      setTimeout(() => setJustConnected(false), 4000);
    }
  }, [searchParams, fetchGcalStatus]);

  const handleConnect = async () => {
    setConnecting(true);
    try {
      const data = await api.get<{ url: string }>(
        `/api/v1/workspaces/${workspaceId}/google-calendar/auth-url`,
      );
      window.location.href = data.url;
    } catch {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    try {
      await api.post(`/api/v1/workspaces/${workspaceId}/google-calendar/disconnect`, {});
      await fetchGcalStatus();
    } catch {
    } finally {
      setDisconnecting(false);
    }
  };

  const placeholderIntegrations = [
    { id: "slack", name: "Slack", desc: "Send notifications and commands from Slack" },
    { id: "github", name: "GitHub", desc: "Link commits, PRs, and issues to tasks" },
    { id: "linear", name: "Linear", desc: "Sync issues and tasks bi-directionally" },
  ];

  return (
    <div>
      <h3 className="font-heading" style={{ fontSize: 16, fontWeight: 600, marginBottom: 18 }}>Integrations</h3>

      {justConnected && (
        <div style={{
          fontSize: 13, padding: "10px 14px", borderRadius: "var(--r-sm)", marginBottom: 16,
          background: "hsla(142 50% 55% / 0.1)", border: "1px solid hsla(142 50% 55% / 0.3)", color: "hsl(142 50% 65%)",
        }}>
          Google Calendar connected successfully! Your meetings and tasks with due dates will now sync automatically.
        </div>
      )}

      <div className="flex flex-col gap-3">
        {/* Google Calendar — real integration */}
        <div
          className="flex items-center gap-4 rounded-[var(--r-md)] p-4"
          style={{ background: "var(--bg-overlay)", border: `1px solid ${gcalStatus?.connected ? "hsla(142 50% 55% / 0.3)" : "var(--border-subtle)"}` }}
        >
          <div
            className="grid place-items-center rounded-lg"
            style={{
              width: 40, height: 40,
              background: gcalStatus?.connected ? "hsla(142 50% 55% / 0.1)" : "var(--bg-surface)",
              border: `1px solid ${gcalStatus?.connected ? "hsla(142 50% 55% / 0.3)" : "var(--border-subtle)"}`,
              fontSize: 18, flexShrink: 0,
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
            </svg>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 500 }}>Google Calendar</div>
            <div style={{ fontSize: "12.5px", color: "var(--text-secondary)", marginTop: 2 }}>
              {gcalStatus?.connected
                ? "Connected — meetings and task due dates sync automatically"
                : gcalStatus?.configured
                  ? "Sync meetings and task due dates to your Google Calendar"
                  : "Not configured — set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET env vars"}
            </div>
          </div>
          {gcalStatus?.connected ? (
            <button
              className="rounded px-3 py-1.5 text-xs font-medium transition-colors"
              style={{
                background: "hsla(0 65% 55% / 0.1)", color: "hsl(0 65% 70%)",
                border: "1px solid hsla(0 65% 55% / 0.3)",
              }}
              onClick={handleDisconnect}
              disabled={disconnecting}
            >
              {disconnecting ? "..." : "Disconnect"}
            </button>
          ) : (
            <button
              className="rounded px-3 py-1.5 text-xs font-medium transition-colors"
              style={{
                background: "var(--accent)", color: "white",
                border: "1px solid var(--accent)",
                opacity: gcalStatus?.configured ? 1 : 0.4,
              }}
              onClick={handleConnect}
              disabled={!gcalStatus?.configured || connecting}
            >
              {connecting ? "Redirecting..." : "Connect"}
            </button>
          )}
        </div>

        {/* Placeholder integrations */}
        {placeholderIntegrations.map((int) => (
          <div
            key={int.id}
            className="flex items-center gap-4 rounded-[var(--r-md)] p-4"
            style={{ background: "var(--bg-overlay)", border: "1px solid var(--border-subtle)" }}
          >
            <div
              className="grid place-items-center rounded-lg"
              style={{
                width: 40, height: 40, background: "var(--bg-surface)",
                border: "1px solid var(--border-subtle)", fontSize: 18, flexShrink: 0,
              }}
            >
              {int.name.charAt(0)}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 500 }}>{int.name}</div>
              <div style={{ fontSize: "12.5px", color: "var(--text-secondary)", marginTop: 2 }}>{int.desc}</div>
            </div>
            <button
              className="rounded px-3 py-1.5 text-xs font-medium transition-colors"
              style={{
                background: "var(--bg-surface)", color: "var(--text-tertiary)",
                border: "1px solid var(--border-subtle)", opacity: 0.5,
              }}
              disabled
            >
              Coming soon
            </button>
          </div>
        ))}
      </div>
      <p style={{ fontSize: "12.5px", color: "var(--text-tertiary)", marginTop: 16 }}>
        More integrations coming soon. Webhooks and API keys available in a future update.
      </p>
    </div>
  );
}

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState<TabId>("profile");

  return (
    <div style={{ maxWidth: 720, margin: "0 auto", padding: "36px 32px 80px" }}>
      <h1 className="font-heading" style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em", marginBottom: 24 }}>
        Settings
      </h1>

      {/* Tab row */}
      <div className="flex gap-1 mb-8" style={{ borderBottom: "1px solid var(--border-subtle)", paddingBottom: 0 }}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className="relative px-3 py-2 text-sm font-medium transition-colors"
            style={{
              color: activeTab === tab.id ? "var(--text-primary)" : "var(--text-secondary)",
              borderBottom: activeTab === tab.id ? "2px solid var(--accent)" : "2px solid transparent",
              marginBottom: -1,
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === "profile" && <ProfileTab />}
      {activeTab === "security" && <SecurityTab />}
      {activeTab === "preferences" && <PreferencesTab />}
      {activeTab === "general" && <GeneralTab />}
      {activeTab === "members" && <MembersTab />}
      {activeTab === "integrations" && <IntegrationsTab />}
    </div>
  );
}
