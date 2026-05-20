"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { useParams } from "next/navigation";
import {
  Image as ImageIcon,
  Smile,
  MessageSquare,
  X,
  Upload,
} from "lucide-react";
import { TiptapEditor } from "@/components/editor/tiptap-editor";
import { api } from "@/lib/api";
import { formatRelativeTime } from "@/lib/utils";
import { useWorkspaceStore } from "@/stores/workspace";

const EMOJI_OPTIONS = [
  "📄", "📝", "📋", "📌", "📎", "📂", "📁", "🗂️",
  "💡", "🔥", "⭐", "🎯", "🚀", "✅", "❌", "⚡",
  "🎨", "🔧", "🛠️", "📊", "📈", "💬", "🤖", "🧠",
  "🏠", "🌍", "🔑", "🔒", "❤️", "💎", "🎉", "📚",
  "🐛", "🧪", "🔬", "🏗️", "📐", "🗓️", "⏰", "🎵",
];

interface PageData {
  id: string;
  title: string;
  icon_emoji: string | null;
  content_type: string;
  cover_image_url: string | null;
  content_text: string | null;
  created_at: string;
  updated_at: string;
}

export default function PageEditorPage() {
  const params = useParams();
  const workspaceId = params.workspaceId as string;
  const pageId = params.pageId as string;

  const [page, setPage] = useState<PageData | null>(null);
  const [title, setTitle] = useState("");
  const [icon, setIcon] = useState("📄");
  const [hasCover, setHasCover] = useState(false);
  const [coverUrl, setCoverUrl] = useState("");
  const [coverInputOpen, setCoverInputOpen] = useState(false);
  const [content, setContent] = useState("");
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const coverFileRef = useRef<HTMLInputElement>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const treeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const fetchPageTree = useWorkspaceStore((s) => s.fetchPageTree);
  const currentWs = useWorkspaceStore((s) => s.current);

  useEffect(() => {
    api.get<PageData>(`/api/v1/workspaces/${workspaceId}/pages/${pageId}`).then((data) => {
      setPage(data);
      setTitle(data.title || "Untitled");
      setIcon(data.icon_emoji || "📄");
      setHasCover(!!data.cover_image_url);
      setCoverUrl(data.cover_image_url || "");
      setContent(data.content_text || "");
    });
  }, [workspaceId, pageId]);

  const saveDebounced = useCallback(
    (updates: Partial<PageData>) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        api.put(`/api/v1/workspaces/${workspaceId}/pages/${pageId}`, updates).catch(() => {});
      }, 800);
    },
    [workspaceId, pageId],
  );

  const refreshTree = useCallback(() => {
    if (treeTimer.current) clearTimeout(treeTimer.current);
    treeTimer.current = setTimeout(() => {
      if (currentWs) fetchPageTree(currentWs.id);
    }, 1200);
  }, [currentWs, fetchPageTree]);

  const handleTitleChange = useCallback(
    (newTitle: string) => {
      setTitle(newTitle);
      saveDebounced({ title: newTitle });
      refreshTree();
    },
    [saveDebounced, refreshTree],
  );

  const handleContentChange = useCallback(
    (html: string) => {
      setContent(html);
      saveDebounced({ content_text: html });
    },
    [saveDebounced],
  );

  const handleIconChange = useCallback(
    (emoji: string) => {
      setIcon(emoji);
      setEmojiPickerOpen(false);
      saveDebounced({ icon_emoji: emoji });
      refreshTree();
    },
    [saveDebounced, refreshTree],
  );

  const handleRemoveIcon = useCallback(() => {
    setIcon("📄");
    setEmojiPickerOpen(false);
    api.put(`/api/v1/workspaces/${workspaceId}/pages/${pageId}`, { icon_emoji: "" }).catch(() => {});
    refreshTree();
  }, [workspaceId, pageId, refreshTree]);

  const handleCoverToggle = useCallback(
    (show: boolean) => {
      setHasCover(show);
      if (!show) {
        setCoverUrl("");
        api.put(`/api/v1/workspaces/${workspaceId}/pages/${pageId}`, { cover_image_url: "" }).catch(() => {});
      }
    },
    [workspaceId, pageId],
  );

  const handleCoverChange = useCallback(
    (url: string) => {
      setCoverUrl(url);
      setCoverInputOpen(false);
      api.put(`/api/v1/workspaces/${workspaceId}/pages/${pageId}`, { cover_image_url: url }).catch(() => {});
    },
    [workspaceId, pageId],
  );

  const handleTitleKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      document.querySelector<HTMLElement>(".tiptap-wrap .ProseMirror")?.focus();
    }
  }, []);

  return (
    <div className="editor-wrap">
      {hasCover && (
        <div
          className="cover"
          style={
            coverUrl
              ? coverUrl.startsWith("linear-gradient")
                ? { background: coverUrl }
                : { backgroundImage: `url(${coverUrl})`, backgroundSize: "cover", backgroundPosition: "center" }
              : undefined
          }
        >
          <div className="cover-actions">
            <button onClick={() => handleCoverToggle(false)}>Remove</button>
            <button onClick={() => setCoverInputOpen(!coverInputOpen)}>Change cover</button>
          </div>
          <input
            ref={coverFileRef}
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                const formData = new FormData();
                formData.append("file", file);
                const data = await api.upload<{ url?: string }>(
                  `/api/v1/workspaces/${workspaceId}/files/upload`,
                  formData,
                );
                if (data.url) handleCoverChange(data.url);
                else throw new Error("No URL returned");
              } catch {
                const reader = new FileReader();
                reader.onload = () => {
                  if (typeof reader.result === "string") handleCoverChange(reader.result);
                };
                reader.readAsDataURL(file);
              }
              if (coverFileRef.current) coverFileRef.current.value = "";
            }}
          />
          {coverInputOpen && (
            <>
              <div
                style={{ position: "fixed", inset: 0, zIndex: 50 }}
                onClick={() => setCoverInputOpen(false)}
              />
              <div
                style={{
                  position: "absolute",
                  top: "100%",
                  right: 16,
                  zIndex: 51,
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "var(--r-md)",
                  boxShadow: "var(--shadow-lg)",
                  padding: 12,
                  width: 340,
                }}
              >
                {/* Gradient presets */}
                <div style={{ fontSize: 12, fontWeight: 500, color: "var(--text-secondary)", marginBottom: 8 }}>
                  Gradients
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(5, 1fr)",
                    gap: 6,
                    marginBottom: 12,
                  }}
                >
                  {[
                    "linear-gradient(135deg, hsl(250 80% 35%), hsl(280 60% 50%))",
                    "linear-gradient(135deg, hsl(210 80% 35%), hsl(180 60% 45%))",
                    "linear-gradient(135deg, hsl(38 80% 40%), hsl(20 70% 50%))",
                    "linear-gradient(135deg, hsl(142 50% 30%), hsl(180 50% 40%))",
                    "linear-gradient(135deg, hsl(0 60% 35%), hsl(330 60% 45%))",
                    "linear-gradient(135deg, hsl(210 30% 15%), hsl(220 20% 25%))",
                    "linear-gradient(135deg, hsl(280 50% 35%), hsl(310 60% 50%))",
                    "linear-gradient(135deg, hsl(180 50% 30%), hsl(210 60% 40%))",
                    "linear-gradient(135deg, hsl(38 60% 30%), hsl(45 80% 50%))",
                    "linear-gradient(135deg, hsl(0 0% 15%), hsl(0 0% 25%))",
                  ].map((grad) => (
                    <button
                      key={grad}
                      onClick={() => {
                        setCoverUrl("");
                        handleCoverChange(grad);
                      }}
                      style={{
                        width: "100%",
                        height: 32,
                        borderRadius: "var(--r-sm)",
                        background: grad,
                        border: coverUrl === grad ? "2px solid var(--accent)" : "1px solid var(--border-subtle)",
                        cursor: "pointer",
                      }}
                    />
                  ))}
                </div>

                {/* Upload from PC */}
                <div style={{ fontSize: 12, fontWeight: 500, color: "var(--text-secondary)", marginBottom: 8 }}>
                  Upload image
                </div>
                <button
                  className="flex items-center gap-1.5 rounded px-3 py-1.5 text-xs w-full justify-center"
                  style={{
                    background: "var(--bg-overlay)",
                    border: "1px solid var(--border-subtle)",
                    color: "var(--text-secondary)",
                    marginBottom: 12,
                    cursor: "pointer",
                  }}
                  onClick={() => coverFileRef.current?.click()}
                >
                  <Upload size={12} />
                  Choose from computer
                </button>

                {/* URL input */}
                <div style={{ fontSize: 12, fontWeight: 500, color: "var(--text-secondary)", marginBottom: 8 }}>
                  Image URL
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.target as HTMLFormElement;
                    const input = form.elements.namedItem("coverUrl") as HTMLInputElement;
                    if (input.value.trim()) handleCoverChange(input.value.trim());
                  }}
                  className="flex gap-2"
                >
                  <input
                    name="coverUrl"
                    type="url"
                    defaultValue={coverUrl.startsWith("linear-gradient") ? "" : coverUrl}
                    placeholder="https://example.com/image.jpg"
                    style={{
                      flex: 1,
                      fontSize: 12,
                      padding: "6px 8px",
                      borderRadius: "var(--r-sm)",
                      border: "1px solid var(--border-subtle)",
                      background: "var(--bg-base)",
                      color: "var(--text-primary)",
                      outline: "none",
                      fontFamily: "inherit",
                    }}
                  />
                  <button type="submit" className="tb-btn primary" style={{ fontSize: 12, padding: "6px 12px" }}>
                    Set
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      )}

      <div className={`editor ${hasCover ? "with-cover" : ""}`}>
        <div style={{ position: "relative", display: "inline-block" }}>
          <div
            className="page-icon"
            role="button"
            tabIndex={0}
            onClick={() => setEmojiPickerOpen(!emojiPickerOpen)}
          >
            {icon}
          </div>

          {emojiPickerOpen && (
            <>
              <div
                style={{ position: "fixed", inset: 0, zIndex: 50 }}
                onClick={() => setEmojiPickerOpen(false)}
              />
              <div
                style={{
                  position: "absolute",
                  top: "100%",
                  left: 0,
                  zIndex: 51,
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "var(--r-lg)",
                  boxShadow: "var(--shadow-lg)",
                  padding: "12px",
                  width: 280,
                }}
              >
                <div className="flex items-center justify-between mb-2">
                  <span style={{ fontSize: "12px", fontWeight: 500, color: "var(--text-secondary)" }}>
                    Choose icon
                  </span>
                  <button
                    className="tb-btn icon"
                    style={{ color: "var(--text-tertiary)" }}
                    onClick={handleRemoveIcon}
                    title="Remove icon"
                  >
                    <X size={12} />
                  </button>
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(8, 1fr)",
                    gap: 2,
                  }}
                >
                  {EMOJI_OPTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      onClick={() => handleIconChange(emoji)}
                      className="grid place-items-center rounded transition-colors"
                      style={{
                        width: 30,
                        height: 30,
                        fontSize: 18,
                        cursor: "pointer",
                        background: icon === emoji ? "var(--accent-dim)" : "transparent",
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-overlay)")}
                      onMouseLeave={(e) => (e.currentTarget.style.background = icon === emoji ? "var(--accent-dim)" : "transparent")}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="add-meta">
          {!hasCover && (
            <button onClick={() => handleCoverToggle(true)}>
              <ImageIcon size={14} />
              Add cover
            </button>
          )}
          <button onClick={() => setEmojiPickerOpen(true)}>
            <Smile size={14} />
            Add icon
          </button>
          <button
            onClick={() => {
              document.querySelector<HTMLElement>(".tiptap-wrap .ProseMirror")?.focus();
            }}
            title="Jump to editor"
          >
            <MessageSquare size={14} />
            Add comment
          </button>
        </div>

        <textarea
          className="page-title"
          value={title}
          onChange={(e) => handleTitleChange(e.target.value)}
          onKeyDown={handleTitleKeyDown}
          placeholder="Untitled"
          rows={1}
          style={{ height: "auto", overflow: "hidden" }}
          onInput={(e) => {
            const target = e.target as HTMLTextAreaElement;
            target.style.height = "auto";
            target.style.height = target.scrollHeight + "px";
          }}
        />

        <TiptapEditor content={content} onChange={handleContentChange} workspaceId={workspaceId} />

        <div className="meta-bar">
          <span>{page ? `Created ${formatRelativeTime(page.created_at)}` : ""}</span>
          <span className="dot" />
          <span>{page ? `Last edited ${formatRelativeTime(page.updated_at)}` : ""}</span>
          <span className="dot" />
          <span style={{ fontFamily: "var(--font-mono, monospace)", fontSize: 11 }}>
            {pageId.slice(0, 8)}
          </span>
        </div>
      </div>
    </div>
  );
}
