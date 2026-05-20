import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  handleMockRequest,
  resetMockState,
  setMockDelay,
  getMockUser,
} from "../src/lib/mock/handlers";
import { DEMO_CREDENTIALS } from "../src/lib/mock/data";

describe("Mock API Handlers", () => {
  beforeEach(() => {
    resetMockState();
    setMockDelay(0);
  });

  describe("Auth lifecycle", () => {
    it("logs in with email or username, refreshes, updates profile, and logs out", async () => {
      const res = await handleMockRequest<{
        user: { id: string; email: string; display_name: string };
        access_token: string;
        refresh_token: string;
      }>("POST", "/api/v1/auth/login", {
        email: DEMO_CREDENTIALS.email,
        password: DEMO_CREDENTIALS.password,
      });

      assert.equal(res.user.email, DEMO_CREDENTIALS.email);
      assert.ok(res.access_token.startsWith("mock-token-"));
      assert.ok(res.refresh_token.startsWith("mock-refresh-"));

      const me = await handleMockRequest<{ id: string; display_name: string }>(
        "GET",
        "/api/v1/auth/me",
      );
      assert.equal(me.id, res.user.id);

      const updated = await handleMockRequest<{ display_name: string }>(
        "PUT",
        "/api/v1/auth/me",
        { display_name: "Maya C." },
      );
      assert.equal(updated.display_name, "Maya C.");

      const refreshed = await handleMockRequest<{ access_token: string }>(
        "POST",
        "/api/v1/auth/refresh",
      );
      assert.ok(refreshed.access_token.startsWith("mock-token-"));

      await handleMockRequest("POST", "/api/v1/auth/logout");
      assert.equal(getMockUser(), null);
      await assert.rejects(
        () => handleMockRequest("GET", "/api/v1/auth/me"),
        (err: { status: number }) => err.status === 401,
      );
    });

    it("rejects invalid credentials with 401 and duplicate registration with 409", async () => {
      await assert.rejects(
        () =>
          handleMockRequest("POST", "/api/v1/auth/login", {
            email: DEMO_CREDENTIALS.email,
            password: "wrong",
          }),
        (err: { status: number }) => err.status === 401,
      );

      await assert.rejects(
        () =>
          handleMockRequest("POST", "/api/v1/auth/register", {
            email: DEMO_CREDENTIALS.email,
            username: "newuser",
            display_name: "Dup User",
          }),
        (err: { status: number }) => err.status === 409,
      );

      const checkTaken = await handleMockRequest<{ available: boolean }>(
        "GET",
        "/api/v1/auth/check-username?username=maya",
      );
      assert.equal(checkTaken.available, false);

      const checkFree = await handleMockRequest<{ available: boolean }>(
        "GET",
        "/api/v1/auth/check-username?username=fresh_dev",
      );
      assert.equal(checkFree.available, true);

      const reg = await handleMockRequest<{ user: { username: string } }>(
        "POST",
        "/api/v1/auth/register",
        {
          email: "fresh@nexus.dev",
          username: "fresh_dev",
          display_name: "Fresh Dev",
        },
      );
      assert.equal(reg.user.username, "fresh_dev");
    });
  });

  describe("Workspaces & Pages CRUD / Tree / Trash", () => {
    it("creates, updates, favorites, soft-deletes, restores, and permanently deletes pages", async () => {
      const workspaces = await handleMockRequest<{ id: string; slug: string }[]>(
        "GET",
        "/api/v1/workspaces",
      );
      assert.ok(workspaces.length >= 2);
      const wsId = workspaces[0].id;

      const created = await handleMockRequest<{ id: string; title: string }>(
        "POST",
        `/api/v1/workspaces/${wsId}/pages`,
        { title: "Architecture Notes", icon_emoji: "🏗️" },
      );
      assert.equal(created.title, "Architecture Notes");

      await handleMockRequest(
        "PUT",
        `/api/v1/workspaces/${wsId}/pages/${created.id}`,
        { title: "Architecture Notes v2", content_text: "<p>Updated spec</p>" },
      );

      const fetched = await handleMockRequest<{ title: string; content_text: string }>(
        "GET",
        `/api/v1/workspaces/${wsId}/pages/${created.id}`,
      );
      assert.equal(fetched.title, "Architecture Notes v2");
      assert.equal(fetched.content_text, "<p>Updated spec</p>");

      const fav = await handleMockRequest<{ is_favorited: boolean }>(
        "POST",
        `/api/v1/workspaces/${wsId}/pages/${created.id}/favorite`,
      );
      assert.equal(fav.is_favorited, true);

      // Soft delete -> appears in trash and disappears from tree
      await handleMockRequest("DELETE", `/api/v1/workspaces/${wsId}/pages/${created.id}`);
      const trash = await handleMockRequest<{ id: string }[]>(
        "GET",
        `/api/v1/workspaces/${wsId}/pages/trash`,
      );
      assert.ok(trash.some((p) => p.id === created.id));

      // Restore -> back in tree
      await handleMockRequest("POST", `/api/v1/workspaces/${wsId}/pages/${created.id}/restore`);
      const tree = await handleMockRequest<{ id: string }[]>(
        "GET",
        `/api/v1/workspaces/${wsId}/pages/tree`,
      );
      assert.ok(tree.some((p) => p.id === created.id));

      // Permanent delete -> 404
      await handleMockRequest("DELETE", `/api/v1/workspaces/${wsId}/pages/${created.id}/permanent`);
      await assert.rejects(
        () => handleMockRequest("GET", `/api/v1/workspaces/${wsId}/pages/${created.id}`),
        (err: { status: number }) => err.status === 404,
      );
    });
  });

  describe("Tasks, Comments, Decisions & Search", () => {
    it("supports full task lifecycle, comments, decisions, and full-text search", async () => {
      const created = await handleMockRequest<{ id: string; status: string }>(
        "POST",
        "/api/v1/workspaces/ws-001/tasks",
        { title: "Verify Cloud Run standalone server", status: "todo", priority: "high" },
      );
      assert.equal(created.status, "todo");

      const updated = await handleMockRequest<{ status: string; completed_at: string | null }>(
        "PUT",
        `/api/v1/workspaces/ws-001/tasks/${created.id}`,
        { status: "done" },
      );
      assert.equal(updated.status, "done");
      assert.ok(updated.completed_at);

      await handleMockRequest(
        "POST",
        `/api/v1/workspaces/ws-001/tasks/${created.id}/comments`,
        { content: "Smoke tested HTTP 200 on /login" },
      );
      const comments = await handleMockRequest<{ content: string }[]>(
        "GET",
        `/api/v1/workspaces/ws-001/tasks/${created.id}/comments`,
      );
      assert.equal(comments.length, 1);

      const searchResults = await handleMockRequest<{ entity_type: string; title: string }[]>(
        "GET",
        "/api/v1/workspaces/ws-001/search?q=Cloud%20Run",
      );
      assert.ok(searchResults.some((r) => r.entity_type === "task" && r.title.includes("Cloud Run")));

      const dec = await handleMockRequest<{ id: string; status: string }>(
        "POST",
        "/api/v1/workspaces/ws-001/decisions",
        { title: "Deploy demo on Cloud Run", summary: "Use standalone Next.js container." },
      );
      assert.equal(dec.status, "active");

      const activeDecisions = await handleMockRequest<{ id: string }[]>(
        "GET",
        "/api/v1/workspaces/ws-001/decisions?status=active",
      );
      assert.ok(activeDecisions.some((d) => d.id === dec.id));

      await handleMockRequest("DELETE", `/api/v1/workspaces/ws-001/tasks/${created.id}`);
      await handleMockRequest("DELETE", `/api/v1/workspaces/ws-001/decisions/${dec.id}`);
    });
  });

  describe("Meetings, Graph, Agents, Workflows, Whiteboards & AI", () => {
    it("converts meeting action items to tasks and syncs completion status", async () => {
      const detail = await handleMockRequest<{
        meeting: { id: string; action_items: { id: string; text: string }[] };
        participants: { user_id: string }[];
      }>("GET", "/api/v1/workspaces/ws-001/meetings/mt-001");
      assert.ok(detail.participants.length >= 2);

      const actionItem = detail.meeting.action_items[0];
      const converted = await handleMockRequest<{ id: string; title: string }>(
        "POST",
        "/api/v1/workspaces/ws-001/meetings/mt-001/convert-action-item",
        { action_item_id: actionItem.id, title: actionItem.text },
      );
      assert.equal(converted.title, actionItem.text);

      await handleMockRequest(
        "POST",
        "/api/v1/workspaces/ws-001/meetings/mt-001/toggle-action-item",
        { action_item_id: actionItem.id, completed: true },
      );
      const tasks = await handleMockRequest<{ id: string; status: string }[]>(
        "GET",
        "/api/v1/workspaces/ws-001/tasks",
      );
      const syncedTask = tasks.find((t) => t.id === converted.id);
      assert.equal(syncedTask?.status, "done");
    });

    it("supports knowledge graph CRUD and sync", async () => {
      const syncRes = await handleMockRequest<{ nodes_created: number; edges_created: number }>(
        "POST",
        "/api/v1/workspaces/ws-001/graph/sync",
      );
      assert.equal(typeof syncRes.nodes_created, "number");

      const node = await handleMockRequest<{ id: string }>(
        "POST",
        "/api/v1/workspaces/ws-001/graph/nodes",
        { label: "Cloud Run", entity_type: "concept" },
      );
      const graph = await handleMockRequest<{ nodes: { id: string }[]; edges: unknown[] }>(
        "GET",
        "/api/v1/workspaces/ws-001/graph",
      );
      assert.ok(graph.nodes.some((n) => n.id === node.id));

      await handleMockRequest("DELETE", `/api/v1/workspaces/ws-001/graph/nodes/${node.id}`);
    });

    it("runs AI agents, executes workflows with logs, saves whiteboards, and chats with AI", async () => {
      const runRes = await handleMockRequest<{ suggestions_created: number }>(
        "POST",
        "/api/v1/workspaces/ws-001/agents/ag-001/run",
      );
      assert.equal(runRes.suggestions_created, 1);

      const suggestions = await handleMockRequest<{ id: string; status: string }[]>(
        "GET",
        "/api/v1/workspaces/ws-001/agents/ag-001/suggestions",
      );
      await handleMockRequest(
        "POST",
        `/api/v1/workspaces/ws-001/agents/ag-001/suggestions/${suggestions[0].id}/accept`,
      );

      const exec = await handleMockRequest<{ id: string; status: string }>(
        "POST",
        "/api/v1/workspaces/ws-001/workflows/wf-001/execute",
        {},
      );
      assert.equal(exec.status, "completed");

      const logs = await handleMockRequest<{ node_id: string }[]>(
        "GET",
        `/api/v1/workspaces/ws-001/workflows/wf-001/executions/${exec.id}/logs`,
      );
      assert.ok(logs.length >= 3);

      const wb = await handleMockRequest<{ id: string }>(
        "POST",
        "/api/v1/workspaces/ws-001/whiteboards",
        { title: "Test Diagram" },
      );
      await handleMockRequest("PUT", `/api/v1/workspaces/ws-001/whiteboards/${wb.id}`, {
        crdt_state: JSON.stringify({ stickies: [{ id: "1", x: 0, y: 0, text: "Hi", color: "yellow" }], shapes: [] }),
      });

      const conv = await handleMockRequest<{ id: string }>(
        "POST",
        "/api/v1/workspaces/ws-001/ai/conversations",
        { title: "Task overview" },
      );
      const reply = await handleMockRequest<{
        user_message: { role: string };
        assistant_message: { role: string; content: string };
      }>("POST", `/api/v1/workspaces/ws-001/ai/conversations/${conv.id}/messages`, {
        content: "What are our overdue tasks?",
      });
      assert.equal(reply.user_message.role, "user");
      assert.equal(reply.assistant_message.role, "assistant");
      assert.ok(reply.assistant_message.content.includes("active tasks"));

      const health = await handleMockRequest<{
        total_pages: number;
        total_tasks: number;
        overdue_tasks: number;
      }>("GET", "/api/v1/workspaces/ws-001/health-dashboard");
      assert.ok(health.total_pages > 0);
      assert.ok(health.total_tasks > 0);
      assert.ok(health.overdue_tasks >= 1);

      const notifs = await handleMockRequest<{ data: { id: string; is_read: boolean }[] }>(
        "GET",
        "/api/v1/workspaces/ws-001/notifications",
      );
      assert.ok(notifs.data.some((n) => !n.is_read));
      await handleMockRequest("POST", "/api/v1/workspaces/ws-001/notifications/read-all");
      const afterRead = await handleMockRequest<{ data: { is_read: boolean }[] }>(
        "GET",
        "/api/v1/workspaces/ws-001/notifications",
      );
      assert.ok(afterRead.data.every((n) => n.is_read));
    });

    it("returns 404 for unknown endpoints", async () => {
      await assert.rejects(
        () => handleMockRequest("GET", "/api/v1/does-not-exist"),
        (err: { status: number }) => err.status === 404,
      );
    });
  });
});
