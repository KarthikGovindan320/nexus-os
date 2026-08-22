"use client";

import { useEditor, EditorContent, BubbleMenu } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Image from "@tiptap/extension-image";
import Link from "@tiptap/extension-link";
import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import Table from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCursor from "@tiptap/extension-collaboration-cursor";
import { common, createLowlight } from "lowlight";
import * as Y from "yjs";
import { useEffect, useMemo, useRef } from "react";
import type { AnyExtension } from "@tiptap/react";
import { EditorToolbar, isSafeUrl } from "./editor-toolbar";
import { toast } from "sonner";

const lowlight = createLowlight(common);

interface TiptapEditorProps {
  content?: string;
  onChange?: (html: string) => void;
  editable?: boolean;
  ydoc?: Y.Doc;
  provider?: { awareness: unknown } | null;
  userName?: string;
  userColor?: string;
  workspaceId?: string;
}

export function TiptapEditor({
  content,
  onChange,
  editable = true,
  ydoc,
  provider,
  userName = "Anonymous",
  userColor = "#4A90D9",
  workspaceId,
}: TiptapEditorProps) {
  const initialContent = useRef(content);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const extensions = useMemo(() => {
    const exts: AnyExtension[] = [
      StarterKit.configure({
        codeBlock: false,
        history: ydoc ? false : undefined,
      }),
      Placeholder.configure({
        placeholder: ({ node }) => {
          if (node.type.name === "heading") return "Heading";
          return "Start writing, or press / for commands...";
        },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Image.configure({ allowBase64: true }),
      Link.configure({ openOnClick: false, autolink: true }),
      CodeBlockLowlight.configure({ lowlight }),
      Table.configure({ resizable: true }),
      TableRow,
      TableCell,
      TableHeader,
    ];

    if (ydoc) {
      exts.push(
        Collaboration.configure({
          document: ydoc,
        }),
      );
      if (provider) {
        exts.push(
          CollaborationCursor.configure({
            provider,
            user: { name: userName, color: userColor },
          }),
        );
      }
    }

    return exts;
  }, [ydoc, provider, userName, userColor]);

  const editor = useEditor({
    immediatelyRender: false,
    extensions,
    content: ydoc ? undefined : initialContent.current,
    editable,
    editorProps: {
      attributes: {
        class: "doc-body",
      },
    },
    onUpdate: ({ editor: ed }) => {
      onChangeRef.current?.(ed.getHTML());
    },
  });

  useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);

  useEffect(() => {
    if (editor && !ydoc && content !== undefined && content !== editor.getHTML()) {
      editor.commands.setContent(content, false);
    }
  }, [editor, content, ydoc]);

  if (!editor) return null;

  return (
    <div className="tiptap-wrap">
      {editable && <EditorToolbar editor={editor} workspaceId={workspaceId} />}
      <BubbleMenu
        editor={editor}
        tippyOptions={{ duration: 150, placement: "top" }}
        className="bubble-menu"
      >
        <button
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={editor.isActive("bold") ? "active" : ""}
        >
          B
        </button>
        <button
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={editor.isActive("italic") ? "active" : ""}
        >
          I
        </button>
        <button
          onClick={() => editor.chain().focus().toggleStrike().run()}
          className={editor.isActive("strike") ? "active" : ""}
        >
          S
        </button>
        <button
          onClick={() => editor.chain().focus().toggleCode().run()}
          className={editor.isActive("code") ? "active" : ""}
        >
          {"<>"}
        </button>
        <span className="tb-sep" />
        <button
          onClick={() => {
            const url = window.prompt("URL");
            if (!url) return;
            if (!isSafeUrl(url)) {
              toast.error("Invalid URL. Only http:, https:, mailto:, or relative / paths are allowed.");
              return;
            }
            editor.chain().focus().setLink({ href: url.trim() }).run();
          }}
          className={editor.isActive("link") ? "active" : ""}
        >
          Link
        </button>
      </BubbleMenu>
      <EditorContent editor={editor} />
    </div>
  );
}
