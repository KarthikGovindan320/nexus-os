"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useParams } from "next/navigation";
import {
  Sparkles,
  X,
  Send,
  Plus,
  MessageSquare,
  Trash2,
  Upload,
  FileText,
  ArrowLeft,
  Loader2,
  Terminal,
} from "lucide-react";
import { useWorkspaceStore } from "@/stores/workspace";
import { api } from "@/lib/api";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
}

interface Conversation {
  id: string;
  title: string | null;
  created_at: string;
  updated_at: string;
}

interface UploadedFile {
  id: string;
  file_name: string;
  file_size: number;
  created_at: string;
}

type View = "chat" | "history";

export function AiPanel() {
  const params = useParams();
  const workspaceId = params.workspaceId as string;
  const { aiPanelOpen, toggleAiPanel } = useWorkspaceStore();

  const [view, setView] = useState<View>("chat");
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [model, setModel] = useState("");
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const modelsFetched = useRef(false);

  useEffect(() => {
    setConversationId(null);
    setMessages([]);
    setConversations([]);
    setUploadedFiles([]);
    modelsFetched.current = false;
  }, [workspaceId]);

  useEffect(() => {
    if (!aiPanelOpen || modelsFetched.current || !workspaceId) return;
    api
      .get<{ models: string[]; default_model: string }>(
        `/api/v1/workspaces/${workspaceId}/ai/models`
      )
      .then((res) => {
        modelsFetched.current = true;
        setAvailableModels(res.models || []);
        setModel((prev) => prev || res.default_model || (res.models?.[0] ?? ""));
      })
      .catch(() => {});
  }, [aiPanelOpen, workspaceId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages]);

  const fetchConversations = useCallback(async () => {
    try {
      const data = await api.get<Conversation[]>(
        `/api/v1/workspaces/${workspaceId}/ai/conversations`
      );
      setConversations(data || []);
    } catch {
      setConversations([]);
    }
  }, [workspaceId]);

  const loadConversation = useCallback(
    async (convId: string) => {
      try {
        const msgs = await api.get<Message[]>(
          `/api/v1/workspaces/${workspaceId}/ai/conversations/${convId}/messages`
        );
        setMessages(msgs || []);
        setConversationId(convId);
        setView("chat");
      } catch {
        setMessages([]);
        return;
      }

      try {
        const files = await api.get<UploadedFile[]>(
          `/api/v1/workspaces/${workspaceId}/ai/conversations/${convId}/files`
        );
        setUploadedFiles(files || []);
      } catch {
        setUploadedFiles([]);
      }
    },
    [workspaceId]
  );

  const newConversation = useCallback(() => {
    setConversationId(null);
    setMessages([]);
    setUploadedFiles([]);
    setView("chat");
  }, []);

  const deleteConversation = useCallback(
    async (convId: string) => {
      try {
        await api.delete(
          `/api/v1/workspaces/${workspaceId}/ai/conversations/${convId}`
        );
        setConversations((prev) => prev.filter((c) => c.id !== convId));
        if (conversationId === convId) {
          newConversation();
        }
      } catch {}
    },
    [workspaceId, conversationId, newConversation]
  );

  const openHistory = useCallback(() => {
    fetchConversations();
    setView("history");
  }, [fetchConversations]);

  const uploadFile = useCallback(
    async (file: File) => {
      setUploading(true);
      try {
        let convId = conversationId;
        if (!convId) {
          const conv = await api.post<Conversation>(
            `/api/v1/workspaces/${workspaceId}/ai/conversations`,
            { title: `File: ${file.name.slice(0, 60)}` }
          );
          convId = conv.id;
          setConversationId(convId);
        }
        const formData = new FormData();
        formData.append("file", file);
        const result = await api.upload<UploadedFile>(
          `/api/v1/workspaces/${workspaceId}/ai/conversations/${convId}/files`,
          formData
        );
        setUploadedFiles((prev) => [...prev, result]);
      } catch {}
      setUploading(false);
    },
    [workspaceId, conversationId]
  );

  const send = useCallback(async () => {
    if (!input.trim() || sending) return;
    const text = input.trim();
    setInput("");
    setSending(true);

    const optimisticMsg: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content: text,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticMsg]);

    try {
      let convId = conversationId;
      if (!convId) {
        const conv = await api.post<Conversation>(
          `/api/v1/workspaces/${workspaceId}/ai/conversations`,
          { title: text.slice(0, 80) }
        );
        convId = conv.id;
        setConversationId(convId);
      }

      const response = await api.post<{
        user_message: Message;
        assistant_message: Message;
      }>(
        `/api/v1/workspaces/${workspaceId}/ai/conversations/${convId}/messages`,
        {
          content: text,
          model: model || undefined,
        }
      );

      setMessages((prev) => {
        const withoutOptimistic = prev.filter(
          (m) => m.id !== optimisticMsg.id
        );
        const newMessages = [response.user_message];
        if (response.assistant_message) {
          newMessages.push(response.assistant_message);
        }
        return [...withoutOptimistic, ...newMessages];
      });
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: "Sorry, something went wrong. Please try again.",
          created_at: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  }, [input, sending, conversationId, workspaceId, model]);

  if (!aiPanelOpen) return null;

  return (
    <aside className="ai-panel">
      {/* Header */}
      <div className="ai-head">
        {view === "history" ? (
          <>
            <button
              className="tb-btn icon"
              onClick={() => setView("chat")}
              title="Back to chat"
            >
              <ArrowLeft size={14} />
            </button>
            <div style={{ flex: 1 }}>
              <div className="ai-title">Chat History</div>
            </div>
            <button
              className="tb-btn icon"
              onClick={toggleAiPanel}
              title="Close"
            >
              <X size={14} />
            </button>
          </>
        ) : (
          <>
            <div className="ai-icon" style={model === "claude-code" ? { background: "hsla(25, 90%, 55%, 0.15)", color: "hsl(25, 90%, 60%)" } : undefined}>
              {model === "claude-code" ? <Terminal size={14} /> : <Sparkles size={14} />}
            </div>
            <div style={{ flex: 1 }}>
              <div className="ai-title">{model === "claude-code" ? "Claude Code" : "Nexus AI"}</div>
              <div className="ai-model">{model === "claude-code" ? "Agentic · DB + Codebase access" : (model || "loading...")}</div>
            </div>
            <div className="ai-actions">
              <button
                className="tb-btn icon"
                title="Chat history"
                onClick={openHistory}
              >
                <MessageSquare size={14} />
              </button>
              <button
                className="tb-btn icon"
                title="New conversation"
                onClick={newConversation}
              >
                <Plus size={14} />
              </button>
              <button
                className="tb-btn icon"
                onClick={toggleAiPanel}
                title="Close"
              >
                <X size={14} />
              </button>
            </div>
          </>
        )}
      </div>

      {/* History View */}
      {view === "history" && (
        <div className="ai-messages" style={{ gap: 4, padding: "8px 12px" }}>
          {conversations.length === 0 ? (
            <div className="ai-empty">
              <MessageSquare
                size={24}
                style={{ color: "var(--text-tertiary)", marginBottom: 12 }}
              />
              <p
                style={{
                  fontSize: 13,
                  color: "var(--text-secondary)",
                }}
              >
                No conversations yet
              </p>
            </div>
          ) : (
            conversations.map((conv) => (
              <div
                key={conv.id}
                className="ai-history-item"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "10px 12px",
                  borderRadius: "var(--r-md)",
                  cursor: "pointer",
                  background:
                    conv.id === conversationId
                      ? "var(--accent-dim)"
                      : "transparent",
                  border: "1px solid transparent",
                  transition: "background 0.15s",
                }}
                onClick={() => loadConversation(conv.id)}
                onMouseEnter={(e) => {
                  if (conv.id !== conversationId)
                    (e.currentTarget as HTMLElement).style.background =
                      "var(--bg-overlay)";
                }}
                onMouseLeave={(e) => {
                  if (conv.id !== conversationId)
                    (e.currentTarget as HTMLElement).style.background =
                      "transparent";
                }}
              >
                <MessageSquare
                  size={14}
                  style={{ color: "var(--text-tertiary)", flexShrink: 0 }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 500,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {conv.title || "Untitled conversation"}
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      color: "var(--text-tertiary)",
                      marginTop: 2,
                    }}
                  >
                    {new Date(conv.updated_at).toLocaleDateString([], {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </div>
                </div>
                <button
                  className="tb-btn icon"
                  style={{
                    opacity: 0.4,
                    flexShrink: 0,
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteConversation(conv.id);
                  }}
                  title="Delete conversation"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* Chat View */}
      {view === "chat" && (
        <>
          {/* Uploaded files bar */}
          {uploadedFiles.length > 0 && (
            <div
              style={{
                padding: "8px 16px",
                borderBottom: "1px solid var(--border-subtle)",
                display: "flex",
                flexWrap: "wrap",
                gap: 6,
                alignItems: "center",
              }}
            >
              <FileText
                size={12}
                style={{ color: "var(--text-tertiary)", flexShrink: 0 }}
              />
              {uploadedFiles.map((f) => (
                <span
                  key={f.id}
                  style={{
                    fontSize: 11,
                    padding: "2px 8px",
                    borderRadius: "var(--r-sm)",
                    background: "var(--accent-dim)",
                    color: "var(--accent)",
                    fontWeight: 500,
                  }}
                >
                  {f.file_name}
                </span>
              ))}
            </div>
          )}

          {/* Messages */}
          <div ref={scrollRef} className="ai-messages">
            {messages.length === 0 ? (
              <div className="ai-empty">
                <div className="ai-empty-icon">
                  {model === "claude-code" ? <Terminal size={24} /> : <Sparkles size={24} />}
                </div>
                <p style={{ fontWeight: 500, marginBottom: 4 }}>
                  {model === "claude-code" ? "Claude Code Agent" : "Ask Nexus AI anything"}
                </p>
                <p
                  style={{
                    fontSize: "12.5px",
                    color: "var(--text-secondary)",
                    maxWidth: 260,
                  }}
                >
                  {model === "claude-code"
                    ? "I can read the codebase, query the database, and create/update/delete tasks, pages, meetings, and more — just ask in plain English."
                    : "I have full context of your workspace — tasks, pages, meetings, decisions, workflows, and more."}
                </p>
              </div>
            ) : (
              messages.map((msg) => (
                <div key={msg.id} className={`ai-msg ${msg.role}`}>
                  <div className="ai-msg-content">{msg.content}</div>
                </div>
              ))
            )}
            {sending && (
              <div className="ai-msg assistant">
                <div className="ai-msg-content" style={{ opacity: 0.5 }}>
                  <Loader2
                    size={12}
                    className="spin"
                    style={{
                      display: "inline-block",
                      marginRight: 6,
                      verticalAlign: "middle",
                    }}
                  />
                  Thinking...
                </div>
              </div>
            )}
          </div>

          {/* Input */}
          <div className="ai-input-wrap">
            <div className="ai-input-box">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                placeholder="Ask anything about your workspace..."
                rows={1}
              />
              <input
                ref={fileInputRef}
                type="file"
                hidden
                accept=".txt,.md,.csv,.json,.log,.xml,.html,.js,.ts,.py,.go,.sql,.yaml,.yml,.toml,.ini,.cfg,.env,.sh,.bat,.ps1,.css,.scss"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) uploadFile(file);
                  e.target.value = "";
                }}
              />
              <button
                className="ai-upload-btn"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                title="Upload a file to this conversation"
                style={{
                  padding: 6,
                  background: "transparent",
                  color: uploading
                    ? "var(--accent)"
                    : "var(--text-tertiary)",
                  border: "none",
                  borderRadius: "var(--r-sm)",
                  cursor: "pointer",
                  display: "grid",
                  placeItems: "center",
                  transition: "color 0.15s",
                }}
              >
                {uploading ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <Upload size={14} />
                )}
              </button>
              <button
                className="ai-send"
                onClick={send}
                disabled={!input.trim() || sending}
              >
                <Send size={14} />
              </button>
            </div>
            <div className="ai-input-footer">
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                style={{
                  fontSize: "11px",
                  color: "var(--text-secondary)",
                  background: "transparent",
                  border: "none",
                  outline: "none",
                  fontFamily: "inherit",
                  cursor: "pointer",
                }}
              >
                {availableModels.length > 0 ? (
                  availableModels.map((m) => (
                    <option key={m} value={m}>
                      {m === "claude-code" ? "⚡ Claude Code (Agentic)" : m}
                    </option>
                  ))
                ) : (
                  <option value={model}>{model || "loading..."}</option>
                )}
              </select>
            </div>
          </div>
        </>
      )}
    </aside>
  );
}
