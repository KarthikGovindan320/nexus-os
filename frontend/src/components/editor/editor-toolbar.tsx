"use client";

import type { Editor } from "@tiptap/react";
import { useRef } from "react";
import {
  Bold,
  Italic,
  Strikethrough,
  Code,
  List,
  ListOrdered,
  CheckSquare,
  Quote,
  Minus,
  Image as ImageIcon,
  Upload,
  Link,
  Table,
  Undo,
  Redo,
} from "lucide-react";
import { api } from "@/lib/api";
import { toast } from "sonner";

export function isSafeUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/")) return !trimmed.startsWith("//");
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === "http:" ||
      parsed.protocol === "https:" ||
      parsed.protocol === "mailto:"
    );
  } catch {
    return false;
  }
}

interface ToolbarProps {
  editor: Editor;
  workspaceId?: string;
}

function ToolBtn({
  icon: Icon,
  active,
  onClick,
  title,
}: {
  icon: React.ComponentType<{ size?: number }>;
  active?: boolean;
  onClick: () => void;
  title: string;
}) {
  return (
    <button
      className={`tb-tool ${active ? "active" : ""}`}
      onClick={onClick}
      title={title}
      type="button"
    >
      <Icon size={15} />
    </button>
  );
}

export function EditorToolbar({ editor, workspaceId }: ToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const fallbackToBase64 = () => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          editor.chain().focus().setImage({ src: reader.result }).run();
        }
      };
      reader.readAsDataURL(file);
    };

    if (!workspaceId) {
      fallbackToBase64();
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    try {
      const data = await api.upload<{ url?: string }>(
        `/api/v1/workspaces/${workspaceId}/files/upload`,
        formData,
      );
      if (data.url) {
        editor.chain().focus().setImage({ src: data.url }).run();
      } else {
        throw new Error("No URL returned");
      }
    } catch {
      fallbackToBase64();
    }

    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <div className="editor-toolbar">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={handleFileUpload}
      />
      {/* Block type dropdown */}
      <select
        className="tb-dd"
        value={
          editor.isActive("heading", { level: 1 })
            ? "h1"
            : editor.isActive("heading", { level: 2 })
              ? "h2"
              : editor.isActive("heading", { level: 3 })
                ? "h3"
                : "paragraph"
        }
        onChange={(e) => {
          const val = e.target.value;
          if (val === "paragraph") editor.chain().focus().setParagraph().run();
          else if (val === "h1") editor.chain().focus().toggleHeading({ level: 1 }).run();
          else if (val === "h2") editor.chain().focus().toggleHeading({ level: 2 }).run();
          else if (val === "h3") editor.chain().focus().toggleHeading({ level: 3 }).run();
        }}
      >
        <option value="paragraph">Paragraph</option>
        <option value="h1">Heading 1</option>
        <option value="h2">Heading 2</option>
        <option value="h3">Heading 3</option>
      </select>

      <span className="tb-sep" />

      <ToolBtn icon={Bold} active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()} title="Bold" />
      <ToolBtn icon={Italic} active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()} title="Italic" />
      <ToolBtn icon={Strikethrough} active={editor.isActive("strike")} onClick={() => editor.chain().focus().toggleStrike().run()} title="Strikethrough" />
      <ToolBtn icon={Code} active={editor.isActive("code")} onClick={() => editor.chain().focus().toggleCode().run()} title="Inline code" />

      <span className="tb-sep" />

      <ToolBtn icon={List} active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()} title="Bullet list" />
      <ToolBtn icon={ListOrdered} active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()} title="Numbered list" />
      <ToolBtn icon={CheckSquare} active={editor.isActive("taskList")} onClick={() => editor.chain().focus().toggleTaskList().run()} title="Task list" />

      <span className="tb-sep" />

      <ToolBtn icon={Quote} active={editor.isActive("blockquote")} onClick={() => editor.chain().focus().toggleBlockquote().run()} title="Quote" />
      <ToolBtn
        icon={Code}
        active={editor.isActive("codeBlock")}
        onClick={() => editor.chain().focus().toggleCodeBlock().run()}
        title="Code block"
      />
      <ToolBtn icon={Minus} active={false} onClick={() => editor.chain().focus().setHorizontalRule().run()} title="Divider" />

      <span className="tb-sep" />

      <ToolBtn
        icon={ImageIcon}
        active={false}
        onClick={() => {
          const url = window.prompt("Image URL");
          if (url) editor.chain().focus().setImage({ src: url }).run();
        }}
        title="Image from URL"
      />
      <ToolBtn
        icon={Upload}
        active={false}
        onClick={() => fileInputRef.current?.click()}
        title="Upload image from PC"
      />
      <ToolBtn
        icon={Link}
        active={editor.isActive("link")}
        onClick={() => {
          if (editor.isActive("link")) {
            editor.chain().focus().unsetLink().run();
          } else {
            const url = window.prompt("URL");
            if (!url) return;
            if (!isSafeUrl(url)) {
              toast.error("Invalid URL. Only http:, https:, mailto:, or relative / paths are allowed.");
              return;
            }
            editor.chain().focus().setLink({ href: url.trim() }).run();
          }
        }}
        title="Link"
      />
      <ToolBtn
        icon={Table}
        active={editor.isActive("table")}
        onClick={() => {
          if (editor.isActive("table")) return;
          editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
        }}
        title="Table"
      />

      <span className="tb-sep" />

      <ToolBtn icon={Undo} active={false} onClick={() => editor.chain().focus().undo().run()} title="Undo" />
      <ToolBtn icon={Redo} active={false} onClick={() => editor.chain().focus().redo().run()} title="Redo" />
    </div>
  );
}
