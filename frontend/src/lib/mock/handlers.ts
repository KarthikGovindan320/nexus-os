// ─── Mock API Handlers ───
// Complete in-memory simulation of the NexusOS Go API for Interactive Demo Mode
// (NEXT_PUBLIC_MOCK_MODE=true) and automated unit tests.

import {
  MOCK_USERS,
  createInitialWorkspaces,
  createInitialMembers,
  createInitialPages,
  createInitialTasks,
  createInitialTaskComments,
  createInitialNotifications,
  createInitialDecisions,
  createInitialMeetings,
  createInitialGraph,
  createInitialAgents,
  createInitialSuggestions,
  createInitialWorkflows,
  createInitialExecutions,
  createInitialWhiteboards,
  createInitialActivity,
  createInitialConversations,
  type MockUser,
  type MockWorkspace,
  type MockMember,
  type MockPage,
  type MockTask,
  type MockTaskComment,
  type MockNotification,
  type MockDecision,
  type MockMeeting,
  type MockGraphNode,
  type MockGraphEdge,
  type MockAgent,
  type MockSuggestion,
  type MockWorkflow,
  type MockWorkflowExecution,
  type MockExecutionLog,
  type MockWhiteboard,
  type MockActivityEvent,
  type MockConversation,
  type MockAIMessage,
  type MockConversationFile,
} from "./data";

const TOKEN_PREFIX = "mock-token-";
const REFRESH_PREFIX = "mock-refresh-";

interface PageTreeNode {
  id: string;
  title: string;
  icon_emoji: string | null;
  parent_page_id: string | null;
  sort_order: number;
  is_favorited: boolean;
  children: PageTreeNode[];
}

interface MockState {
  users: Record<string, MockUser>;
  passwords: Map<string, string>;
  workspaces: MockWorkspace[];
  members: MockMember[];
  pages: MockPage[];
  tasks: MockTask[];
  taskComments: MockTaskComment[];
  notifications: MockNotification[];
  decisions: MockDecision[];
  meetings: MockMeeting[];
  graphNodes: MockGraphNode[];
  graphEdges: MockGraphEdge[];
  agents: MockAgent[];
  suggestions: MockSuggestion[];
  workflows: MockWorkflow[];
  executions: MockWorkflowExecution[];
  executionLogs: MockExecutionLog[];
  whiteboards: MockWhiteboard[];
  activity: MockActivityEvent[];
  conversations: MockConversation[];
  aiMessages: MockAIMessage[];
  conversationFiles: MockConversationFile[];
  gcalConnected: boolean;
}

function createFreshState(): MockState {
  const graph = createInitialGraph();
  const execs = createInitialExecutions();
  const convs = createInitialConversations();
  return {
    users: Object.fromEntries(
      Object.entries(MOCK_USERS).map(([k, v]) => [k, { ...v }]),
    ),
    passwords: new Map(Object.values(MOCK_USERS).map((u) => [u.id, "password123"])),
    workspaces: createInitialWorkspaces(),
    members: createInitialMembers(),
    pages: createInitialPages(),
    tasks: createInitialTasks(),
    taskComments: createInitialTaskComments(),
    notifications: createInitialNotifications(),
    decisions: createInitialDecisions(),
    meetings: createInitialMeetings(),
    graphNodes: graph.nodes,
    graphEdges: graph.edges,
    agents: createInitialAgents(),
    suggestions: createInitialSuggestions(),
    workflows: createInitialWorkflows(),
    executions: execs.executions,
    executionLogs: execs.logs,
    whiteboards: createInitialWhiteboards(),
    activity: createInitialActivity(),
    conversations: convs.conversations,
    aiMessages: convs.messages,
    conversationFiles: convs.files,
    gcalConnected: false,
  };
}

let state: MockState = createFreshState();
let currentUser: MockUser | null = null;
let mockDelayMs = 80;
let seq = 1000;

function nextId(prefix: string): string {
  seq += 1;
  return `${prefix}-${Date.now()}-${seq}`;
}

export function resetMockState(): void {
  state = createFreshState();
  currentUser = null;
  seq = 1000;
}

export function setMockDelay(ms: number): void {
  mockDelayMs = Math.max(0, ms);
}

function delay(): Promise<void> {
  if (mockDelayMs <= 0) return Promise.resolve();
  return new Promise((r) => setTimeout(r, mockDelayMs));
}

function resolveCurrentUser(): MockUser | null {
  if (currentUser) return currentUser;
  if (typeof window === "undefined") return null;
  const token = localStorage.getItem("access_token");
  if (token?.startsWith(TOKEN_PREFIX)) {
    const userId = token.slice(TOKEN_PREFIX.length);
    const user = Object.values(state.users).find((u) => u.id === userId);
    if (user) {
      currentUser = user;
      return user;
    }
  }
  return null;
}

function makeTokens(user: MockUser) {
  return {
    access_token: `${TOKEN_PREFIX}${user.id}`,
    refresh_token: `${REFRESH_PREFIX}${user.id}-${Date.now()}`,
  };
}

function recordActivity(
  workspaceId: string,
  eventType: "create" | "update" | "delete",
  entityType: string,
  entityId: string,
  title: string,
) {
  const actor = resolveCurrentUser()?.id || "u-001";
  state.activity.unshift({
    id: nextId("ev"),
    workspace_id: workspaceId,
    actor_user_id: actor,
    event_type: eventType,
    entity_type: entityType,
    entity_id: entityId,
    entity_label: title,
    entity_title: title,
    metadata: null,
    is_undone: false,
    created_at: new Date().toISOString(),
  });
}

function resolveWorkspaceId(paramId: string): string {
  const ws = state.workspaces.find((w) => w.id === paramId || w.slug === paramId);
  return ws ? ws.id : paramId;
}

function buildPageTree(workspaceId?: string): PageTreeNode[] {
  const wsId = workspaceId ? resolveWorkspaceId(workspaceId) : null;
  const active = state.pages.filter((p) => !p.is_deleted && (!wsId || p.workspace_id === wsId));
  const byId = new Map<string, PageTreeNode>();
  for (const p of active) {
    byId.set(p.id, {
      id: p.id,
      title: p.title,
      icon_emoji: p.icon_emoji,
      parent_page_id: p.parent_page_id,
      sort_order: p.sort_order,
      is_favorited: p.is_favorited,
      children: [],
    });
  }
  const roots: PageTreeNode[] = [];
  for (const node of byId.values()) {
    if (node.parent_page_id && byId.has(node.parent_page_id)) {
      byId.get(node.parent_page_id)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  const sortNodes = (list: PageTreeNode[]) => {
    list.sort((a, b) => a.sort_order - b.sort_order);
    list.forEach((n) => sortNodes(n.children));
  };
  sortNodes(roots);
  return roots;
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function generateAssistantReply(prompt: string, workspaceId?: string): string {
  const q = prompt.toLowerCase();
  const wsId = workspaceId ? resolveWorkspaceId(workspaceId) : null;
  const activePages = state.pages.filter((p) => !p.is_deleted && (!wsId || p.workspace_id === wsId));
  const wsTasks = state.tasks.filter((t) => !wsId || t.workspace_id === wsId);
  const wsDecisions = state.decisions.filter((d) => !wsId || d.workspace_id === wsId);
  const wsMeetings = state.meetings.filter((m) => !wsId || m.workspace_id === wsId);
  const openTasks = wsTasks.filter((t) => t.status !== "done" && t.status !== "cancelled");
  const overdueTasks = openTasks.filter(
    (t) => t.due_date && new Date(t.due_date) < new Date(new Date().toDateString()),
  );

  const matchedPage = activePages.find((p) => {
    const titleLower = p.title.toLowerCase().trim();
    return titleLower.length >= 3 && q.includes(titleLower);
  });
  if (matchedPage) {
    const plain = stripHtml(matchedPage.content_text);
    const excerpt = plain.length > 420 ? `${plain.slice(0, 420).trim()}…` : plain;
    return `Here is a summary of ${matchedPage.icon_emoji || "📄"} **${matchedPage.title}**:\n\n${excerpt || "This page does not have any content yet."}`;
  }

  if (q.includes("task") || q.includes("overdue") || q.includes("sprint") || q.includes("priority")) {
    const lines = openTasks
      .slice(0, 5)
      .map((t) => `- **${t.title}** (${t.status.replace("_", " ")} · ${t.priority})`);
    return `You currently have **${openTasks.length} active tasks** (${overdueTasks.length} overdue):\n\n${lines.join("\n")}\n\nTip: drag cards across columns on the **Tasks** board or convert meeting action items directly into tasks.`;
  }

  if (q.includes("decision") || q.includes("architecture")) {
    const lines = wsDecisions
      .slice(0, 4)
      .map((d) => `- **${d.title}** (*${d.status}*): ${d.summary}`);
    return `Here are the recorded decisions in your workspace:\n\n${lines.join("\n")}`;
  }

  if (q.includes("meeting") || q.includes("transcript") || q.includes("action")) {
    const lines = wsMeetings
      .slice(0, 3)
      .map((m) => `- **${m.title}** (${m.mode} · ${m.status}, ${m.action_items.length} action items)`);
    return `Recent meetings in **Acme Engineering**:\n\n${lines.join("\n")}\n\nOpen **Q2 AI Agents & Transcription Kickoff** to inspect a diarized transcript and convert action items into tasks.`;
  }

  if (q.includes("page") || q.includes("doc") || q.includes("summarize") || q.includes("summary")) {
    const lines = activePages.slice(0, 5).map((p) => `- ${p.icon_emoji || "📄"} **${p.title}**`);
    return `Your workspace currently contains **${activePages.length} active pages**:\n\n${lines.join("\n")}\n\nAsk me about any specific doc, task backlog, decision, or meeting.`;
  }

  return `I reviewed your **Acme Engineering** workspace (**${activePages.length} pages**, **${openTasks.length} open tasks**, **${wsDecisions.length} decisions**, and **${wsMeetings.length} meetings**).\n\nRegarding *"${prompt.slice(0, 90)}"*: in this interactive Demo Mode, responses are synthesized locally from your live session state. Try asking me to summarize **tasks**, **decisions**, **meetings**, or **pages** — or connect a local Ollama instance or Claude Code when running the full Go backend!`;
}

function matchPath(pattern: string, path: string): Record<string, string> | null {
  const patternParts = pattern.split("/");
  const pathParts = path.split("/");
  if (patternParts.length !== pathParts.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < patternParts.length; i++) {
    if (patternParts[i].startsWith(":")) {
      params[patternParts[i].slice(1)] = decodeURIComponent(pathParts[i]);
    } else if (patternParts[i] !== pathParts[i]) {
      return null;
    }
  }
  return params;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handler = (body: any, params: Record<string, string>, query: URLSearchParams) => any;

interface Route {
  method: string;
  pattern: string;
  handler: Handler;
}

const routes: Route[] = [
  // ── Auth ──
  {
    method: "GET",
    pattern: "/api/v1/auth/check-username",
    handler: (_body, _params, query) => {
      const username = (query.get("username") || "").trim().toLowerCase();
      const taken = Object.values(state.users).some((u) => u.username.toLowerCase() === username);
      return { available: username.length >= 3 && !taken };
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/auth/login",
    handler: (body) => {
      const identifier = String(body?.email || "").trim().toLowerCase();
      const user = Object.values(state.users).find(
        (u) => u.email.toLowerCase() === identifier || u.username.toLowerCase() === identifier,
      );
      const expectedPassword = user ? (state.passwords.get(user.id) ?? "password123") : null;
      if (!user || body?.password !== expectedPassword) {
        throw { status: 401, message: "Incorrect email or password. Please try again." };
      }
      currentUser = user;
      return { user, ...makeTokens(user) };
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/auth/register",
    handler: (body) => {
      const email = String(body?.email || "").trim().toLowerCase();
      const username = String(body?.username || "").trim().toLowerCase();
      const existing = Object.values(state.users).find(
        (u) => u.email.toLowerCase() === email || u.username.toLowerCase() === username,
      );
      if (existing) throw { status: 409, message: "Email or username already taken." };
      const newUser: MockUser = {
        id: nextId("u"),
        email,
        username,
        display_name: body?.display_name || username,
        avatar_url: null,
        avatar_color: "#6C63FF",
      };
      state.users[newUser.username] = newUser;
      state.passwords.set(newUser.id, String(body?.password || "password123"));
      currentUser = newUser;
      return { user: newUser, ...makeTokens(newUser) };
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/auth/refresh",
    handler: (body) => {
      let user: MockUser | null = null;
      const refreshToken = typeof body?.refresh_token === "string" ? body.refresh_token : "";
      if (refreshToken.startsWith(REFRESH_PREFIX)) {
        const rest = refreshToken.slice(REFRESH_PREFIX.length);
        user =
          Object.values(state.users).find(
            (u) => rest === u.id || rest.startsWith(`${u.id}-`),
          ) || null;
      }
      if (!user) {
        user = resolveCurrentUser();
      }
      if (!user) throw { status: 401, message: "Invalid refresh token." };
      currentUser = user;
      return makeTokens(user);
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/auth/logout",
    handler: () => {
      currentUser = null;
      return {};
    },
  },
  {
    method: "GET",
    pattern: "/api/v1/auth/me",
    handler: () => {
      const user = resolveCurrentUser();
      if (!user) throw { status: 401, message: "Not authenticated." };
      return user;
    },
  },
  {
    method: "PUT",
    pattern: "/api/v1/auth/me",
    handler: (body) => {
      const user = resolveCurrentUser();
      if (!user) throw { status: 401, message: "Not authenticated." };
      const updated: MockUser = {
        ...user,
        ...(body?.display_name !== undefined ? { display_name: body.display_name } : {}),
        ...(body?.username !== undefined ? { username: body.username } : {}),
        ...(body?.avatar_url !== undefined ? { avatar_url: body.avatar_url } : {}),
        ...(body?.avatar_color !== undefined ? { avatar_color: body.avatar_color } : {}),
      };
      currentUser = updated;
      for (const [k, u] of Object.entries(state.users)) {
        if (u.id === user.id) state.users[k] = updated;
      }
      for (const member of state.members) {
        if (member.user_id === user.id) {
          if (body?.display_name !== undefined) member.display_name = body.display_name;
          if (body?.username !== undefined) member.username = body.username;
          if (body?.avatar_url !== undefined) member.avatar_url = body.avatar_url;
          if (body?.avatar_color !== undefined) member.avatar_color = body.avatar_color;
        }
      }
      return updated;
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/auth/forgot-password",
    handler: () => ({ message: "If an account exists, a reset link has been sent." }),
  },
  {
    method: "POST",
    pattern: "/api/v1/auth/reset-password",
    handler: () => ({ message: "Password updated." }),
  },
  {
    method: "POST",
    pattern: "/api/v1/auth/change-password",
    handler: (body) => {
      const user = resolveCurrentUser();
      if (user && body?.new_password) {
        state.passwords.set(user.id, String(body.new_password));
      }
      return { message: "Password changed." };
    },
  },
  {
    method: "PUT",
    pattern: "/api/v1/auth/change-password",
    handler: (body) => {
      const user = resolveCurrentUser();
      if (user && body?.new_password) {
        state.passwords.set(user.id, String(body.new_password));
      }
      return { message: "Password changed." };
    },
  },

  // ── Workspaces & Members ──
  {
    method: "GET",
    pattern: "/api/v1/workspaces",
    handler: () => state.workspaces,
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces",
    handler: (body) => {
      const now = new Date().toISOString();
      const name = String(body?.name || "New Workspace").trim();
      const slug =
        body?.slug ||
        name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "") ||
        `ws-${Date.now()}`;
      const ws: MockWorkspace = {
        id: nextId("ws"),
        name,
        slug,
        icon_emoji: body?.icon_emoji || name.charAt(0).toUpperCase(),
        description: body?.description || null,
        owner_id: resolveCurrentUser()?.id || "u-001",
        created_at: now,
        updated_at: now,
      };
      state.workspaces.push(ws);
      return ws;
    },
  },
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId",
    handler: (_body, params) =>
      state.workspaces.find(
        (w) => w.id === params.workspaceId || w.slug === params.workspaceId,
      ) || state.workspaces[0],
  },
  {
    method: "PUT",
    pattern: "/api/v1/workspaces/:workspaceId",
    handler: (body, params) => {
      const ws = state.workspaces.find(
        (w) => w.id === params.workspaceId || w.slug === params.workspaceId,
      );
      if (!ws) throw { status: 404, message: "Workspace not found" };
      Object.assign(ws, body, { updated_at: new Date().toISOString() });
      return ws;
    },
  },
  {
    method: "DELETE",
    pattern: "/api/v1/workspaces/:workspaceId",
    handler: (_body, params) => {
      state.workspaces = state.workspaces.filter(
        (w) => w.id !== params.workspaceId && w.slug !== params.workspaceId,
      );
      return { deleted: true };
    },
  },
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/members",
    handler: () => state.members,
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/invite",
    handler: (body) => {
      const email = String(body?.email || "").trim();
      const role = (body?.role || "editor") as "owner" | "editor" | "viewer";
      const username = email.split("@")[0] || `guest${seq}`;
      const invited: MockMember = {
        user_id: nextId("u"),
        display_name: username.charAt(0).toUpperCase() + username.slice(1),
        username,
        avatar_url: null,
        avatar_color: "#6C63FF",
        role,
      };
      state.members.push(invited);
      return { message: `Invitation sent to ${email}`, member: invited };
    },
  },

  // ── Pages & Trash ──
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/pages/tree",
    handler: (_body, params) => buildPageTree(params.workspaceId),
  },
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/pages/trash",
    handler: (_body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      return state.pages
        .filter((p) => p.is_deleted && p.workspace_id === wsId)
        .map((p) => ({
          id: p.id,
          title: p.title,
          icon_emoji: p.icon_emoji,
          deleted_at: p.deleted_at,
        }));
    },
  },
  {
    method: "DELETE",
    pattern: "/api/v1/workspaces/:workspaceId/pages/trash",
    handler: (_body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      state.pages = state.pages.filter((p) => !(p.is_deleted && p.workspace_id === wsId));
      return { emptied: true };
    },
  },
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/pages",
    handler: (_body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      const active = state.pages.filter((p) => !p.is_deleted && p.workspace_id === wsId);
      return { data: active, total: active.length, page: 1, per_page: 50 };
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/pages",
    handler: (body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      const now = new Date().toISOString();
      const page: MockPage = {
        id: nextId("p"),
        workspace_id: wsId,
        title: body?.title || "Untitled",
        icon_emoji: body?.icon_emoji ?? "📄",
        parent_page_id: body?.parent_page_id || null,
        sort_order: state.pages.length,
        is_favorited: false,
        content_type: "doc",
        cover_image_url: body?.cover_image_url ?? null,
        content_text: body?.content_text || "",
        is_deleted: false,
        deleted_at: null,
        created_at: now,
        updated_at: now,
      };
      state.pages.push(page);
      recordActivity(wsId, "create", "page", page.id, page.title);
      return page;
    },
  },
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/pages/:pageId",
    handler: (_body, params) => {
      const page = state.pages.find((p) => p.id === params.pageId);
      if (!page) throw { status: 404, message: "Page not found" };
      return page;
    },
  },
  {
    method: "PUT",
    pattern: "/api/v1/workspaces/:workspaceId/pages/:pageId",
    handler: (body, params) => {
      const page = state.pages.find((p) => p.id === params.pageId);
      if (!page) throw { status: 404, message: "Page not found" };
      if (body?.title !== undefined) page.title = body.title;
      if (body?.icon_emoji !== undefined) page.icon_emoji = body.icon_emoji || null;
      if (body?.cover_image_url !== undefined) page.cover_image_url = body.cover_image_url || null;
      if (body?.content_text !== undefined) page.content_text = body.content_text;
      page.updated_at = new Date().toISOString();
      recordActivity(params.workspaceId, "update", "page", page.id, page.title);
      return page;
    },
  },
  {
    method: "DELETE",
    pattern: "/api/v1/workspaces/:workspaceId/pages/:pageId",
    handler: (_body, params) => {
      const page = state.pages.find((p) => p.id === params.pageId);
      if (!page) throw { status: 404, message: "Page not found" };
      page.is_deleted = true;
      page.deleted_at = new Date().toISOString();
      recordActivity(params.workspaceId, "delete", "page", page.id, page.title);
      return { deleted: true };
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/pages/:pageId/restore",
    handler: (_body, params) => {
      const page = state.pages.find((p) => p.id === params.pageId);
      if (!page) throw { status: 404, message: "Page not found" };
      page.is_deleted = false;
      page.deleted_at = null;
      return page;
    },
  },
  {
    method: "DELETE",
    pattern: "/api/v1/workspaces/:workspaceId/pages/:pageId/permanent",
    handler: (_body, params) => {
      state.pages = state.pages.filter((p) => p.id !== params.pageId);
      return { deleted: true };
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/pages/:pageId/favorite",
    handler: (_body, params) => {
      const page = state.pages.find((p) => p.id === params.pageId);
      if (!page) throw { status: 404, message: "Page not found" };
      page.is_favorited = !page.is_favorited;
      return { is_favorited: page.is_favorited };
    },
  },

  // ── Tasks & Comments ──
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/tasks",
    handler: (_body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      return state.tasks.filter((t) => t.workspace_id === wsId);
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/tasks",
    handler: (body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      const now = new Date().toISOString();
      const assigneeId = body?.assignee_user_id ?? body?.assignee_id ?? null;
      const member = assigneeId ? state.members.find((m) => m.user_id === assigneeId) : null;
      const task: MockTask = {
        id: nextId("t"),
        workspace_id: wsId,
        title: body?.title || "Untitled task",
        description: body?.description ?? null,
        status: body?.status || "todo",
        priority: body?.priority || "medium",
        assignee_user_id: assigneeId,
        assignee_display_name: member?.display_name ?? null,
        assignee_avatar_color: member?.avatar_color ?? null,
        due_date: body?.due_date ?? null,
        labels: Array.isArray(body?.labels) ? body.labels : [],
        sort_order: state.tasks.length,
        completed_at: body?.status === "done" ? now : null,
        created_at: now,
        updated_at: now,
      };
      state.tasks.push(task);
      recordActivity(wsId, "create", "task", task.id, task.title);
      return task;
    },
  },
  {
    method: "PUT",
    pattern: "/api/v1/workspaces/:workspaceId/tasks/:taskId",
    handler: (body, params) => {
      const task = state.tasks.find((t) => t.id === params.taskId);
      if (!task) throw { status: 404, message: "Task not found" };
      if (body?.title !== undefined) task.title = body.title;
      if (body?.description !== undefined) task.description = body.description;
      if (body?.status !== undefined) {
        task.status = body.status;
        task.completed_at = body.status === "done" ? new Date().toISOString() : null;
      }
      if (body?.priority !== undefined) task.priority = body.priority;
      if (body?.due_date !== undefined) task.due_date = body.due_date || null;
      if (body?.labels !== undefined) task.labels = body.labels;
      if (body?.assignee_user_id !== undefined) {
        task.assignee_user_id = body.assignee_user_id || null;
        const m = task.assignee_user_id
          ? state.members.find((x) => x.user_id === task.assignee_user_id)
          : null;
        task.assignee_display_name = m?.display_name ?? null;
        task.assignee_avatar_color = m?.avatar_color ?? null;
      }
      task.updated_at = new Date().toISOString();
      recordActivity(params.workspaceId, "update", "task", task.id, task.title);
      return task;
    },
  },
  {
    method: "DELETE",
    pattern: "/api/v1/workspaces/:workspaceId/tasks/:taskId",
    handler: (_body, params) => {
      const idx = state.tasks.findIndex((t) => t.id === params.taskId);
      if (idx === -1) throw { status: 404, message: "Task not found" };
      const [removed] = state.tasks.splice(idx, 1);
      recordActivity(params.workspaceId, "delete", "task", removed.id, removed.title);
      return { deleted: true };
    },
  },
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/tasks/:taskId/comments",
    handler: (_body, params) => state.taskComments.filter((c) => c.task_id === params.taskId),
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/tasks/:taskId/comments",
    handler: (body, params) => {
      const comment: MockTaskComment = {
        id: nextId("tc"),
        task_id: params.taskId,
        user_id: resolveCurrentUser()?.id || "u-001",
        content: String(body?.content || ""),
        created_at: new Date().toISOString(),
      };
      state.taskComments.push(comment);
      return comment;
    },
  },

  // ── Notifications (Inbox) ──
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/notifications",
    handler: (_body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      const items = state.notifications.filter((n) => n.workspace_id === wsId);
      return {
        data: items,
        total_count: items.length,
        page: 1,
        per_page: 50,
      };
    },
  },
  {
    method: "PUT",
    pattern: "/api/v1/workspaces/:workspaceId/notifications/:notificationId/read",
    handler: (_body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      const n = state.notifications.find(
        (x) => x.id === params.notificationId && x.workspace_id === wsId,
      );
      if (n) n.is_read = true;
      return { message: "notification marked as read" };
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/notifications/:notificationId/read",
    handler: (_body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      const n = state.notifications.find(
        (x) => x.id === params.notificationId && x.workspace_id === wsId,
      );
      if (n) n.is_read = true;
      return { message: "notification marked as read" };
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/notifications/read-all",
    handler: (_body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      state.notifications.forEach((n) => {
        if (n.workspace_id === wsId) n.is_read = true;
      });
      return { message: "all notifications marked as read" };
    },
  },

  // ── Search ──
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/search",
    handler: (_body, params, query) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      const q = (query.get("q") || "").trim().toLowerCase();
      if (!q) return [];
      const results: {
        id: string;
        entity_type: string;
        entity_id: string;
        title: string;
        snippet: string;
        rank: number;
      }[] = [];

      for (const p of state.pages.filter((x) => !x.is_deleted && x.workspace_id === wsId)) {
        const plain = stripHtml(p.content_text);
        if (p.title.toLowerCase().includes(q) || plain.toLowerCase().includes(q)) {
          results.push({
            id: p.id,
            entity_type: "page",
            entity_id: p.id,
            title: p.title,
            snippet: plain.slice(0, 140),
            rank: p.title.toLowerCase().includes(q) ? 1.0 : 0.7,
          });
        }
      }
      for (const t of state.tasks.filter((x) => x.workspace_id === wsId)) {
        const desc = t.description || "";
        if (
          t.title.toLowerCase().includes(q) ||
          desc.toLowerCase().includes(q) ||
          t.labels.some((l) => l.toLowerCase().includes(q))
        ) {
          results.push({
            id: t.id,
            entity_type: "task",
            entity_id: t.id,
            title: t.title,
            snippet: desc || `Status: ${t.status} · Priority: ${t.priority}`,
            rank: t.title.toLowerCase().includes(q) ? 0.95 : 0.65,
          });
        }
      }
      for (const d of state.decisions.filter((x) => x.workspace_id === wsId)) {
        if (d.title.toLowerCase().includes(q) || d.summary.toLowerCase().includes(q)) {
          results.push({
            id: d.id,
            entity_type: "decision",
            entity_id: d.id,
            title: d.title,
            snippet: d.summary.slice(0, 140),
            rank: 0.8,
          });
        }
      }
      return results.sort((a, b) => b.rank - a.rank);
    },
  },

  // ── Decisions ──
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/decisions",
    handler: (_body, params, query) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      const status = query.get("status");
      const scoped = state.decisions.filter((d) => d.workspace_id === wsId);
      return status && status !== "all"
        ? scoped.filter((d) => d.status === status)
        : scoped;
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/decisions",
    handler: (body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      const now = new Date().toISOString();
      const decision: MockDecision = {
        id: nextId("dec"),
        workspace_id: wsId,
        title: String(body?.title || "Untitled Decision"),
        summary: String(body?.summary || ""),
        rationale: body?.rationale ?? null,
        status: body?.status || "active",
        source_type: body?.source_type || "manual",
        decided_at: now,
        created_at: now,
      };
      state.decisions.unshift(decision);
      recordActivity(wsId, "create", "decision", decision.id, decision.title);
      return decision;
    },
  },
  {
    method: "PUT",
    pattern: "/api/v1/workspaces/:workspaceId/decisions/:decisionId",
    handler: (body, params) => {
      const d = state.decisions.find((x) => x.id === params.decisionId);
      if (!d) throw { status: 404, message: "Decision not found" };
      Object.assign(d, body);
      return d;
    },
  },
  {
    method: "DELETE",
    pattern: "/api/v1/workspaces/:workspaceId/decisions/:decisionId",
    handler: (_body, params) => {
      const idx = state.decisions.findIndex((x) => x.id === params.decisionId);
      if (idx === -1) throw { status: 404, message: "Decision not found" };
      const [removed] = state.decisions.splice(idx, 1);
      recordActivity(params.workspaceId, "delete", "decision", removed.id, removed.title);
      return { deleted: true };
    },
  },

  // ── Meetings & Transcripts ──
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/meetings",
    handler: (_body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      return state.meetings
        .filter((m) => m.workspace_id === wsId)
        .map((m) => ({
          ...m,
          participant_count: m.participant_ids.length,
        }));
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/meetings",
    handler: (body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      const now = new Date().toISOString();
      const participantIds: string[] = Array.isArray(body?.participant_ids)
        ? body.participant_ids
        : [resolveCurrentUser()?.id || "u-001"];
      const meeting: MockMeeting = {
        id: nextId("mt"),
        workspace_id: wsId,
        title: String(body?.title || "Untitled Meeting"),
        description: body?.description ?? null,
        mode: body?.mode || "general",
        status: "scheduled",
        scheduled_at: body?.scheduled_at || now,
        ended_at: null,
        agenda_items: [],
        action_items: [],
        notes: "",
        participant_ids: participantIds,
        recording_storage_key: null,
        recording_file_name: null,
        transcript_status: "none",
        transcript_text: "",
        transcript_segments: [],
        recording_metadata: [],
        created_at: now,
      };
      state.meetings.unshift(meeting);
      recordActivity(wsId, "create", "meeting", meeting.id, meeting.title);
      return { ...meeting, participant_count: meeting.participant_ids.length };
    },
  },
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/meetings/:meetingId",
    handler: (_body, params) => {
      const meeting = state.meetings.find((m) => m.id === params.meetingId);
      if (!meeting) throw { status: 404, message: "Meeting not found" };
      const participants = meeting.participant_ids
        .map((uid) => state.members.find((m) => m.user_id === uid))
        .filter((m): m is MockMember => Boolean(m))
        .map((m) => ({
          user_id: m.user_id,
          role: m.role === "owner" ? "organizer" : "participant",
          display_name: m.display_name,
          avatar_color: m.avatar_color,
        }));
      return { meeting, participants };
    },
  },
  {
    method: "PUT",
    pattern: "/api/v1/workspaces/:workspaceId/meetings/:meetingId",
    handler: (body, params) => {
      const meeting = state.meetings.find((m) => m.id === params.meetingId);
      if (!meeting) throw { status: 404, message: "Meeting not found" };
      if (body?.title !== undefined) meeting.title = body.title;
      if (body?.notes !== undefined) meeting.notes = body.notes;
      if (body?.agenda_items !== undefined) meeting.agenda_items = body.agenda_items;
      if (body?.action_items !== undefined) meeting.action_items = body.action_items;
      if (body?.status !== undefined) {
        meeting.status = body.status;
        if (body.status === "ended") meeting.ended_at = new Date().toISOString();
      }
      return meeting;
    },
  },
  {
    method: "DELETE",
    pattern: "/api/v1/workspaces/:workspaceId/meetings/:meetingId",
    handler: (_body, params) => {
      const idx = state.meetings.findIndex((m) => m.id === params.meetingId);
      if (idx === -1) throw { status: 404, message: "Meeting not found" };
      const [removed] = state.meetings.splice(idx, 1);
      recordActivity(params.workspaceId, "delete", "meeting", removed.id, removed.title);
      return { deleted: true };
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/meetings/:meetingId/participants",
    handler: (body, params) => {
      const meeting = state.meetings.find((m) => m.id === params.meetingId);
      if (!meeting) throw { status: 404, message: "Meeting not found" };
      const uid = String(body?.user_id || "");
      if (uid && !meeting.participant_ids.includes(uid)) {
        meeting.participant_ids.push(uid);
      }
      return { added: true };
    },
  },
  {
    method: "DELETE",
    pattern: "/api/v1/workspaces/:workspaceId/meetings/:meetingId/participants/:userId",
    handler: (_body, params) => {
      const meeting = state.meetings.find((m) => m.id === params.meetingId);
      if (!meeting) throw { status: 404, message: "Meeting not found" };
      meeting.participant_ids = meeting.participant_ids.filter((id) => id !== params.userId);
      return { removed: true };
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/meetings/:meetingId/toggle-action-item",
    handler: (body, params) => {
      const meeting = state.meetings.find((m) => m.id === params.meetingId);
      if (!meeting) throw { status: 404, message: "Meeting not found" };
      const item = meeting.action_items.find((a) => a.id === body?.action_item_id);
      if (item) {
        item.completed = Boolean(body?.completed);
        if (item.converted_task_id) {
          const task = state.tasks.find((t) => t.id === item.converted_task_id);
          if (task) {
            task.status = item.completed ? "done" : "todo";
            task.completed_at = item.completed ? new Date().toISOString() : null;
          }
        }
      }
      return { ok: true };
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/meetings/:meetingId/convert-action-item",
    handler: (body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      const meeting = state.meetings.find((m) => m.id === params.meetingId);
      if (!meeting) throw { status: 404, message: "Meeting not found" };
      const now = new Date().toISOString();
      const assigneeId = body?.assignee_id || null;
      const member = assigneeId ? state.members.find((m) => m.user_id === assigneeId) : null;
      const task: MockTask = {
        id: nextId("t"),
        workspace_id: wsId,
        title: String(body?.title || "Meeting action item"),
        description: `Converted from meeting "${meeting.title}"`,
        status: "todo",
        priority: "medium",
        assignee_user_id: assigneeId,
        assignee_display_name: member?.display_name ?? null,
        assignee_avatar_color: member?.avatar_color ?? null,
        due_date: null,
        labels: ["meeting"],
        sort_order: state.tasks.length,
        completed_at: null,
        created_at: now,
        updated_at: now,
      };
      state.tasks.push(task);
      const item = meeting.action_items.find((a) => a.id === body?.action_item_id);
      if (item) item.converted_task_id = task.id;
      recordActivity(wsId, "create", "task", task.id, task.title);
      return task;
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/meetings/:meetingId/recording",
    handler: (body, params) => {
      const meeting = state.meetings.find((m) => m.id === params.meetingId);
      if (!meeting) throw { status: 404, message: "Meeting not found" };
      meeting.recording_file_name = body?.file_name || "demo-recording.webm";
      meeting.recording_storage_key = `recordings/${params.workspaceId}/${meeting.id}.webm`;
      meeting.transcript_status = "completed";
      meeting.transcript_segments = [
        {
          start: 0,
          end: 9500,
          speaker: "Maya Chen",
          text: `Demo transcription completed for "${meeting.title}". All agenda items and follow-up tasks are captured.`,
        },
        {
          start: 10000,
          end: 19200,
          speaker: "Jordan Park",
          text: "Let's convert the remaining action items directly into Kanban tasks before wrapping up.",
        },
      ];
      meeting.transcript_text = meeting.transcript_segments
        .map((s) => `${s.speaker}: ${s.text}`)
        .join("\n");
      return { status: "processing", file_name: meeting.recording_file_name };
    },
  },
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/meetings/:meetingId/transcript",
    handler: (_body, params) => {
      const meeting = state.meetings.find((m) => m.id === params.meetingId);
      if (!meeting) throw { status: 404, message: "Meeting not found" };
      return {
        transcript_status: meeting.transcript_status,
        transcript_text: meeting.transcript_text,
        transcript_segments: meeting.transcript_segments,
        recording_metadata: meeting.recording_metadata,
      };
    },
  },

  // ── Knowledge Graph ──
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/graph",
    handler: () => ({
      nodes: state.graphNodes,
      edges: state.graphEdges,
    }),
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/graph/sync",
    handler: () => {
      let nodesCreated = 0;
      let edgesCreated = 0;
      const existing = new Set(state.graphNodes.map((n) => `${n.entity_type}:${n.entity_id}`));
      const now = new Date().toISOString();

      for (const p of state.pages.filter((x) => !x.is_deleted)) {
        if (!existing.has(`page:${p.id}`)) {
          const node: MockGraphNode = {
            id: nextId("gn"),
            entity_type: "page",
            entity_id: p.id,
            label: p.title,
            created_at: now,
          };
          state.graphNodes.push(node);
          existing.add(`page:${p.id}`);
          nodesCreated++;
          if (state.graphNodes.length > 1) {
            state.graphEdges.push({
              id: nextId("ge"),
              source_node_id: state.graphNodes[0].id,
              target_node_id: node.id,
              edge_type: "related",
              origin: "ai_inferred",
              confidence: 0.84,
            });
            edgesCreated++;
          }
        }
      }
      for (const d of state.decisions) {
        if (!existing.has(`decision:${d.id}`)) {
          state.graphNodes.push({
            id: nextId("gn"),
            entity_type: "decision",
            entity_id: d.id,
            label: d.title,
            created_at: now,
          });
          existing.add(`decision:${d.id}`);
          nodesCreated++;
        }
      }
      return { nodes_created: nodesCreated, edges_created: edgesCreated };
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/graph/nodes",
    handler: (body) => {
      const node: MockGraphNode = {
        id: nextId("gn"),
        entity_type: body?.entity_type || "concept",
        entity_id: nextId("ent"),
        label: String(body?.label || "New Node"),
        created_at: new Date().toISOString(),
      };
      state.graphNodes.push(node);
      return node;
    },
  },
  {
    method: "DELETE",
    pattern: "/api/v1/workspaces/:workspaceId/graph/nodes/:nodeId",
    handler: (_body, params) => {
      state.graphNodes = state.graphNodes.filter((n) => n.id !== params.nodeId);
      state.graphEdges = state.graphEdges.filter(
        (e) => e.source_node_id !== params.nodeId && e.target_node_id !== params.nodeId,
      );
      return { deleted: true };
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/graph/edges",
    handler: (body) => {
      const edge: MockGraphEdge = {
        id: nextId("ge"),
        source_node_id: body?.source_node_id,
        target_node_id: body?.target_node_id,
        edge_type: body?.edge_type || "related",
        origin: body?.origin || "explicit",
        confidence: 1.0,
      };
      state.graphEdges.push(edge);
      return edge;
    },
  },
  {
    method: "DELETE",
    pattern: "/api/v1/workspaces/:workspaceId/graph/edges/:edgeId",
    handler: (_body, params) => {
      state.graphEdges = state.graphEdges.filter((e) => e.id !== params.edgeId);
      return { deleted: true };
    },
  },

  // ── AI Agents & Suggestions ──
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/agents",
    handler: (_body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      return state.agents.filter((a) => a.workspace_id === wsId);
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/agents",
    handler: (body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      const now = new Date().toISOString();
      const agent: MockAgent = {
        id: nextId("ag"),
        workspace_id: wsId,
        name: String(body?.name || "New Agent"),
        agent_type: body?.agent_type || "assistant",
        description: body?.description ?? null,
        is_active: true,
        last_active_at: null,
        created_at: now,
      };
      state.agents.push(agent);
      return agent;
    },
  },
  {
    method: "PUT",
    pattern: "/api/v1/workspaces/:workspaceId/agents/:agentId",
    handler: (body, params) => {
      const agent = state.agents.find((a) => a.id === params.agentId);
      if (!agent) throw { status: 404, message: "Agent not found" };
      Object.assign(agent, body);
      return agent;
    },
  },
  {
    method: "DELETE",
    pattern: "/api/v1/workspaces/:workspaceId/agents/:agentId",
    handler: (_body, params) => {
      state.agents = state.agents.filter((a) => a.id !== params.agentId);
      state.suggestions = state.suggestions.filter((s) => s.agent_id !== params.agentId);
      return { deleted: true };
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/agents/:agentId/run",
    handler: (_body, params) => {
      const agent = state.agents.find((a) => a.id === params.agentId);
      if (!agent) throw { status: 404, message: "Agent not found" };
      const now = new Date().toISOString();
      agent.last_active_at = now;
      const suggestion: MockSuggestion = {
        id: nextId("sug"),
        agent_id: agent.id,
        suggestion_type: agent.agent_type === "planning" ? "rebalance_sprint" : "improve_doc",
        title: `${agent.name}: Review ${state.tasks.filter((t) => t.status !== "done").length} open tasks against Q2 Roadmap`,
        reasoning: `Generated from live workspace scan of ${state.pages.filter((p) => !p.is_deleted).length} pages and ${state.decisions.length} architectural decisions.`,
        status: "pending",
        created_at: now,
      };
      state.suggestions.unshift(suggestion);
      return { suggestions_created: 1 };
    },
  },
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/agents/:agentId/suggestions",
    handler: (_body, params) => state.suggestions.filter((s) => s.agent_id === params.agentId),
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/agents/:agentId/suggestions/:suggId/accept",
    handler: (_body, params) => {
      const s = state.suggestions.find((x) => x.id === params.suggId);
      if (!s) throw { status: 404, message: "Suggestion not found" };
      s.status = "accepted";
      return s;
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/agents/:agentId/suggestions/:suggId/dismiss",
    handler: (_body, params) => {
      const s = state.suggestions.find((x) => x.id === params.suggId);
      if (!s) throw { status: 404, message: "Suggestion not found" };
      s.status = "dismissed";
      return s;
    },
  },

  // ── Workflows & Executions ──
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/workflows",
    handler: (_body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      return state.workflows.filter((w) => w.workspace_id === wsId);
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/workflows",
    handler: (body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      const now = new Date().toISOString();
      const wf: MockWorkflow = {
        id: nextId("wf"),
        workspace_id: wsId,
        title: String(body?.title || "Untitled Workflow"),
        description: body?.description ?? null,
        workflow_type: "automation",
        trigger_type: body?.trigger_type || "manual",
        trigger_config: {},
        definition: body?.definition || {
          start: "n-trigger",
          nodes: [
            { id: "n-trigger", type: "trigger", label: "Trigger", subLabel: "manual", x: 60, y: 200 },
            { id: "n-end", type: "end", label: "End", x: 400, y: 200 },
          ],
          transitions: [{ from: "n-trigger", to: "n-end" }],
        },
        version: 1,
        is_active: true,
        created_at: now,
        updated_at: now,
      };
      state.workflows.unshift(wf);
      recordActivity(wsId, "create", "workflow", wf.id, wf.title);
      return wf;
    },
  },
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/workflows/:workflowId",
    handler: (_body, params) => {
      const wf = state.workflows.find((w) => w.id === params.workflowId);
      if (!wf) throw { status: 404, message: "Workflow not found" };
      return wf;
    },
  },
  {
    method: "PUT",
    pattern: "/api/v1/workspaces/:workspaceId/workflows/:workflowId",
    handler: (body, params) => {
      const wf = state.workflows.find((w) => w.id === params.workflowId);
      if (!wf) throw { status: 404, message: "Workflow not found" };
      if (body?.title !== undefined) wf.title = body.title;
      if (body?.description !== undefined) wf.description = body.description;
      if (body?.is_active !== undefined) wf.is_active = body.is_active;
      if (body?.definition !== undefined) {
        wf.definition = body.definition;
        wf.version += 1;
      }
      wf.updated_at = new Date().toISOString();
      return wf;
    },
  },
  {
    method: "DELETE",
    pattern: "/api/v1/workspaces/:workspaceId/workflows/:workflowId",
    handler: (_body, params) => {
      const idx = state.workflows.findIndex((w) => w.id === params.workflowId);
      if (idx === -1) throw { status: 404, message: "Workflow not found" };
      const [removed] = state.workflows.splice(idx, 1);
      recordActivity(params.workspaceId, "delete", "workflow", removed.id, removed.title);
      return { deleted: true };
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/workflows/:workflowId/execute",
    handler: (_body, params) => {
      const wf = state.workflows.find((w) => w.id === params.workflowId);
      if (!wf) throw { status: 404, message: "Workflow not found" };
      const now = new Date().toISOString();
      const lastNode = wf.definition.nodes[wf.definition.nodes.length - 1];
      const execution: MockWorkflowExecution = {
        id: nextId("exec"),
        workflow_id: wf.id,
        workspace_id: params.workspaceId,
        status: "completed",
        current_node_id: lastNode?.id ?? null,
        started_at: now,
        completed_at: now,
        workflow_version: wf.version,
        failure_reason: null,
      };
      state.executions.unshift(execution);
      for (const node of wf.definition.nodes) {
        state.executionLogs.push({
          id: nextId("log"),
          execution_id: execution.id,
          node_id: node.id,
          event_type: node.type === "summarize" || node.type === "classify" ? "ai_node_completed" : "node_exited",
          event_data: { message: `Executed step "${node.label}" (${node.type})` },
          occurred_at: now,
        });
      }
      return execution;
    },
  },
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/workflows/:workflowId/executions",
    handler: (_body, params) => state.executions.filter((e) => e.workflow_id === params.workflowId),
  },
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/workflows/:workflowId/executions/:executionId",
    handler: (_body, params) => {
      const exec = state.executions.find((e) => e.id === params.executionId);
      if (!exec) throw { status: 404, message: "Execution not found" };
      return exec;
    },
  },
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/workflows/:workflowId/executions/:executionId/logs",
    handler: (_body, params) => state.executionLogs.filter((l) => l.execution_id === params.executionId),
  },

  // ── Whiteboards ──
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/whiteboards",
    handler: (_body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      return state.whiteboards.filter((b) => b.workspace_id === wsId);
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/whiteboards",
    handler: (body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      const now = new Date().toISOString();
      const wb: MockWhiteboard = {
        id: nextId("wb"),
        workspace_id: wsId,
        title: String(body?.title || "Untitled whiteboard"),
        thumbnail_url: null,
        crdt_state: JSON.stringify({ stickies: [], shapes: [] }),
        created_at: now,
        updated_at: now,
      };
      state.whiteboards.unshift(wb);
      recordActivity(wsId, "create", "whiteboard", wb.id, wb.title);
      return wb;
    },
  },
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/whiteboards/:boardId",
    handler: (_body, params) => {
      const wb = state.whiteboards.find((b) => b.id === params.boardId);
      if (!wb) throw { status: 404, message: "Whiteboard not found" };
      return wb;
    },
  },
  {
    method: "PUT",
    pattern: "/api/v1/workspaces/:workspaceId/whiteboards/:boardId",
    handler: (body, params) => {
      const wb = state.whiteboards.find((b) => b.id === params.boardId);
      if (!wb) throw { status: 404, message: "Whiteboard not found" };
      if (body?.title !== undefined) wb.title = body.title;
      if (body?.crdt_state !== undefined) wb.crdt_state = body.crdt_state;
      wb.updated_at = new Date().toISOString();
      return wb;
    },
  },
  {
    method: "DELETE",
    pattern: "/api/v1/workspaces/:workspaceId/whiteboards/:boardId",
    handler: (_body, params) => {
      state.whiteboards = state.whiteboards.filter((b) => b.id !== params.boardId);
      return { deleted: true };
    },
  },

  // ── AI Assistant Panel ──
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/ai/models",
    handler: () => ({
      models: ["gemma3:4b-it-qat", "deepseek-coder:6.7b", "claude-code"],
      default_model: "gemma3:4b-it-qat",
    }),
  },
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/ai/conversations",
    handler: (_body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      return state.conversations.filter((c) => c.workspace_id === wsId);
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/ai/conversations",
    handler: (body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      const now = new Date().toISOString();
      const conv: MockConversation = {
        id: nextId("conv"),
        workspace_id: wsId,
        title: body?.title || "New conversation",
        created_at: now,
        updated_at: now,
      };
      state.conversations.unshift(conv);
      return conv;
    },
  },
  {
    method: "DELETE",
    pattern: "/api/v1/workspaces/:workspaceId/ai/conversations/:convId",
    handler: (_body, params) => {
      state.conversations = state.conversations.filter((c) => c.id !== params.convId);
      state.aiMessages = state.aiMessages.filter((m) => m.conversation_id !== params.convId);
      state.conversationFiles = state.conversationFiles.filter(
        (f) => f.conversation_id !== params.convId,
      );
      return { deleted: true };
    },
  },
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/ai/conversations/:convId/messages",
    handler: (_body, params) =>
      state.aiMessages.filter((m) => m.conversation_id === params.convId),
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/ai/conversations/:convId/messages",
    handler: (body, params) => {
      const now = new Date().toISOString();
      const content = String(body?.content || "");
      const userMsg: MockAIMessage = {
        id: nextId("msg"),
        conversation_id: params.convId,
        role: "user",
        content,
        created_at: now,
      };
      const assistantMsg: MockAIMessage = {
        id: nextId("msg"),
        conversation_id: params.convId,
        role: "assistant",
        content: generateAssistantReply(content, params.workspaceId),
        created_at: new Date().toISOString(),
      };
      state.aiMessages.push(userMsg, assistantMsg);
      const conv = state.conversations.find((c) => c.id === params.convId);
      if (conv) conv.updated_at = assistantMsg.created_at;
      return { user_message: userMsg, assistant_message: assistantMsg };
    },
  },
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/ai/conversations/:convId/files",
    handler: (_body, params) =>
      state.conversationFiles.filter((f) => f.conversation_id === params.convId),
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/ai/conversations/:convId/files",
    handler: (body, params) => {
      const uploaded: MockConversationFile = {
        id: nextId("cf"),
        conversation_id: params.convId,
        file_name: body?.file_name || "attachment.txt",
        file_size: Number(body?.file_size || 0),
        created_at: new Date().toISOString(),
      };
      state.conversationFiles.push(uploaded);
      return uploaded;
    },
  },

  // ── Files ──
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/files/upload",
    handler: (body) => ({
      id: nextId("file"),
      file_name: body?.file_name || "upload.png",
      url: "",
    }),
  },

  // ── Health Dashboard & Activity / Undo ──
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/health-dashboard",
    handler: (_body, params) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      const activePages = state.pages.filter((p) => !p.is_deleted && p.workspace_id === wsId);
      const wsTasks = state.tasks.filter((t) => t.workspace_id === wsId);
      const thirtyDaysAgo = Date.now() - 30 * 86400000;
      const stalePages = activePages.filter(
        (p) => new Date(p.updated_at).getTime() < thirtyDaysAgo,
      ).length;
      const todayStart = new Date(new Date().toDateString()).getTime();
      const overdueTasks = wsTasks.filter(
        (t) =>
          t.status !== "done" &&
          t.status !== "cancelled" &&
          t.due_date &&
          new Date(t.due_date).getTime() < todayStart,
      ).length;
      return {
        total_pages: activePages.length,
        total_tasks: wsTasks.length,
        stale_pages: stalePages,
        overdue_tasks: overdueTasks,
        computed_live: true,
      };
    },
  },
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/activity",
    handler: (_body, params, query) => {
      const wsId = resolveWorkspaceId(params.workspaceId);
      const perPage = Number(query.get("per_page") || 50);
      const scoped = state.activity.filter((a) => a.workspace_id === wsId);
      return {
        data: scoped.slice(0, perPage),
        total_count: scoped.length,
        page: 1,
        per_page: perPage,
      };
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/activity/:eventId/undo",
    handler: (_body, params) => {
      const ev = state.activity.find((e) => e.id === params.eventId);
      if (ev) ev.is_undone = true;
      return { undone: true };
    },
  },

  // ── Google Calendar ──
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/google-calendar/status",
    handler: () => ({ configured: true, connected: state.gcalConnected }),
  },
  {
    method: "GET",
    pattern: "/api/v1/workspaces/:workspaceId/google-calendar/auth-url",
    handler: (_body, params) => {
      state.gcalConnected = true;
      return { url: `/${params.workspaceId}/settings?tab=integrations&gcal=connected` };
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/google-calendar/disconnect",
    handler: () => {
      state.gcalConnected = false;
      return { disconnected: true };
    },
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/google-calendar/sync-meeting",
    handler: () => ({ synced: true }),
  },
  {
    method: "POST",
    pattern: "/api/v1/workspaces/:workspaceId/google-calendar/sync-task",
    handler: () => ({ synced: true }),
  },
];

export async function handleMockRequest<T>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  await delay();

  const [cleanPath, queryString] = path.split("?");
  const query = new URLSearchParams(queryString || "");
  const normalizedPath = cleanPath.length > 1 ? cleanPath.replace(/\/+$/, "") : cleanPath;

  for (const route of routes) {
    if (route.method !== method) continue;
    const params = matchPath(route.pattern, normalizedPath);
    if (params) {
      try {
        return route.handler(body, params, query) as T;
      } catch (err) {
        const e = err as { status?: number; message?: string };
        throw { status: e.status || 500, message: e.message || "Mock error" };
      }
    }
  }

  throw { status: 404, message: `No mock handler for ${method} ${normalizedPath}` };
}

export function setMockUser(user: MockUser | null) {
  currentUser = user;
}

export function getMockUser(): MockUser | null {
  return currentUser;
}
