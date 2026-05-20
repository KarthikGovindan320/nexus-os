import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { cn, formatDate, formatRelativeTime, getInitials, slugify } from "../src/lib/utils";
import { useUndoStore } from "../src/stores/undo";
import { useWorkspaceStore } from "../src/stores/workspace";
import { useAuthStore } from "../src/stores/auth";

describe("Utilities (src/lib/utils.ts)", () => {
  it("merges tailwind classes cleanly with cn()", () => {
    assert.equal(cn("px-2 py-1", "px-4"), "py-1 px-4");
    assert.equal(cn("text-sm", false && "hidden", "font-medium"), "text-sm font-medium");
  });

  it("extracts up to two uppercase initials", () => {
    assert.equal(getInitials("Maya Chen"), "MC");
    assert.equal(getInitials("Priya Devi Kapoor"), "PD");
    assert.equal(getInitials("solo"), "S");
    assert.equal(getInitials("   "), "");
  });

  it("slugifies headings and workspace names", () => {
    assert.equal(slugify("Acme Engineering!!"), "acme-engineering");
    assert.equal(slugify("  Design_System v3  "), "design-system-v3");
  });

  it("formats dates and relative times", () => {
    assert.match(formatDate("2025-05-18T12:00:00Z"), /May 18, 2025/);
    assert.equal(formatRelativeTime(new Date()), "just now");
    assert.equal(formatRelativeTime(new Date(Date.now() - 5 * 60_000)), "5m ago");
    assert.equal(formatRelativeTime(new Date(Date.now() - 3 * 3600_000)), "3h ago");
    assert.equal(formatRelativeTime(new Date(Date.now() - 2 * 86400_000)), "2d ago");
  });
});

describe("Zustand Stores (undo & workspace)", () => {
  beforeEach(() => {
    useUndoStore.setState({ actions: [] });
    useWorkspaceStore.setState({
      workspaces: [],
      current: null,
      members: [],
      pageTree: [],
      sidebarCollapsed: false,
      aiPanelOpen: false,
      commandPaletteOpen: false,
      unreadCount: 0,
    });
  });

  it("pushes, invokes localUndo, and dismisses undo actions", async () => {
    let reverted = false;
    useUndoStore.getState().push({
      label: "Deleted task",
      localUndo: () => {
        reverted = true;
      },
    });

    const actions = useUndoStore.getState().actions;
    assert.equal(actions.length, 1);
    assert.equal(actions[0].label, "Deleted task");

    await useUndoStore.getState().undo(actions[0].id);
    assert.equal(reverted, true);
    assert.equal(useUndoStore.getState().actions.length, 0);

    useUndoStore.getState().push({ label: "Dismiss me" });
    const id = useUndoStore.getState().actions[0].id;
    useUndoStore.getState().dismiss(id);
    assert.equal(useUndoStore.getState().actions.length, 0);
  });

  it("toggles workspace UI panel states and sets current workspace", () => {
    const store = useWorkspaceStore.getState();
    assert.equal(store.sidebarCollapsed, false);
    assert.equal(store.aiPanelOpen, false);
    assert.equal(store.commandPaletteOpen, false);

    store.toggleSidebar();
    store.toggleAiPanel();
    store.toggleCommandPalette();

    const updated = useWorkspaceStore.getState();
    assert.equal(updated.sidebarCollapsed, true);
    assert.equal(updated.aiPanelOpen, true);
    assert.equal(updated.commandPaletteOpen, true);

    store.setCurrentWorkspace({
      id: "ws-001",
      name: "Acme Engineering",
      slug: "acme-eng",
      icon_emoji: "⚡",
      description: "Core team",
      owner_id: "u-001",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    assert.equal(useWorkspaceStore.getState().current?.slug, "acme-eng");
  });

  it("initializes auth store cleanly and handles unauthenticated fetchUser", async () => {
    useAuthStore.setState({ user: null, isLoading: true, isAuthenticated: false });
    await useAuthStore.getState().fetchUser();
    assert.equal(useAuthStore.getState().isAuthenticated, false);
    assert.equal(useAuthStore.getState().isLoading, false);
    assert.equal(useAuthStore.getState().user, null);
  });
});
