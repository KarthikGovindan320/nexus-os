// ─── Mock Seed Data ───
// Complete, cohesive seeded dataset powering Interactive Demo Mode (NEXT_PUBLIC_MOCK_MODE=true)
// and automated unit tests.

export interface MockUser {
  id: string;
  email: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  avatar_color: string;
}

export interface MockWorkspace {
  id: string;
  name: string;
  slug: string;
  icon_emoji: string | null;
  description: string | null;
  owner_id: string;
  created_at: string;
  updated_at: string;
}

export interface MockMember {
  user_id: string;
  display_name: string;
  username: string;
  avatar_url: string | null;
  avatar_color: string;
  role: "owner" | "editor" | "viewer";
}

export interface MockPage {
  id: string;
  workspace_id: string;
  title: string;
  icon_emoji: string | null;
  parent_page_id: string | null;
  sort_order: number;
  is_favorited: boolean;
  content_type: string;
  cover_image_url: string | null;
  content_text: string;
  is_deleted: boolean;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MockTask {
  id: string;
  workspace_id: string;
  title: string;
  description: string | null;
  status: string;
  priority: "critical" | "high" | "medium" | "low" | "none";
  assignee_user_id: string | null;
  assignee_display_name: string | null;
  assignee_avatar_color: string | null;
  due_date: string | null;
  labels: string[];
  sort_order: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MockTaskComment {
  id: string;
  task_id: string;
  user_id: string;
  content: string;
  created_at: string;
}

export interface MockNotification {
  id: string;
  workspace_id: string;
  type: string;
  title: string;
  body: string | null;
  entity_type: string | null;
  entity_id: string | null;
  actor_display_name: string | null;
  actor_avatar_color: string | null;
  is_read: boolean;
  created_at: string;
}

export interface MockDecision {
  id: string;
  workspace_id: string;
  title: string;
  summary: string;
  rationale: string | null;
  status: string;
  source_type: string;
  decided_at: string;
  created_at: string;
}

export interface MockAgendaItem {
  id: string;
  text: string;
  completed: boolean;
}

export interface MockActionItem {
  id: string;
  text: string;
  assignee_user_id?: string;
  completed: boolean;
  converted_task_id?: string;
}

export interface MockTranscriptSegment {
  start: number;
  end: number;
  text: string;
  speaker: string;
}

export interface MockMetadataEvent {
  type: string;
  name: string;
  speaker?: string;
  text?: string;
  timestamp: number;
  startTime?: number;
  endTime?: number;
  list?: string[];
}

export interface MockMeeting {
  id: string;
  workspace_id: string;
  title: string;
  description: string | null;
  mode: string;
  status: string;
  scheduled_at: string;
  ended_at: string | null;
  agenda_items: MockAgendaItem[];
  action_items: MockActionItem[];
  notes: string;
  participant_ids: string[];
  recording_storage_key: string | null;
  recording_file_name: string | null;
  transcript_status: "none" | "processing" | "completed" | "failed";
  transcript_text: string;
  transcript_segments: MockTranscriptSegment[];
  recording_metadata: MockMetadataEvent[];
  created_at: string;
}

export interface MockGraphNode {
  id: string;
  entity_type: string;
  entity_id: string;
  label: string;
  created_at: string;
}

export interface MockGraphEdge {
  id: string;
  source_node_id: string;
  target_node_id: string;
  edge_type: string;
  origin: string;
  confidence: number | null;
}

export interface MockAgent {
  id: string;
  workspace_id: string;
  name: string;
  agent_type: string;
  description: string | null;
  is_active: boolean;
  last_active_at: string | null;
  created_at: string;
}

export interface MockSuggestion {
  id: string;
  agent_id: string;
  suggestion_type: string;
  title: string;
  reasoning: string;
  status: string;
  created_at: string;
}

export interface MockWfNode {
  id: string;
  type: string;
  label: string;
  subLabel?: string;
  x: number;
  y: number;
  config?: Record<string, string>;
}

export interface MockWfTransition {
  from: string;
  to: string;
  label?: string;
}

export interface MockWorkflow {
  id: string;
  workspace_id: string;
  title: string;
  description: string | null;
  workflow_type: string;
  trigger_type: string;
  trigger_config: Record<string, unknown>;
  definition: {
    start: string;
    nodes: MockWfNode[];
    transitions: MockWfTransition[];
  };
  version: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MockWorkflowExecution {
  id: string;
  workflow_id: string;
  workspace_id: string;
  status: string;
  current_node_id: string | null;
  started_at: string;
  completed_at: string | null;
  workflow_version: number;
  failure_reason: string | null;
}

export interface MockExecutionLog {
  id: string;
  execution_id: string;
  node_id: string;
  event_type: string;
  event_data: { message?: string } | null;
  occurred_at: string;
}

export interface MockWhiteboard {
  id: string;
  workspace_id: string;
  title: string;
  thumbnail_url: string | null;
  crdt_state: string;
  created_at: string;
  updated_at: string;
}

export interface MockActivityEvent {
  id: string;
  workspace_id: string;
  actor_user_id: string;
  event_type: string;
  entity_type: string;
  entity_id: string;
  entity_label: string | null;
  entity_title: string | null;
  metadata: Record<string, unknown> | null;
  is_undone: boolean;
  created_at: string;
}

export interface MockConversation {
  id: string;
  workspace_id: string;
  title: string | null;
  created_at: string;
  updated_at: string;
}

export interface MockAIMessage {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
}

export interface MockConversationFile {
  id: string;
  conversation_id: string;
  file_name: string;
  file_size: number;
  created_at: string;
}

function isoOffset(days: number, hours = 0): string {
  return new Date(Date.now() + days * 86400000 + hours * 3600000).toISOString();
}

function dateOffset(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().split("T")[0];
}

export const DEMO_CREDENTIALS = {
  email: "maya@chen.dev",
  password: "password123",
  workspaceSlug: "acme-eng",
};

export const MOCK_USERS: Record<string, MockUser> = {
  maya: {
    id: "u-001",
    email: "maya@chen.dev",
    username: "maya",
    display_name: "Maya Chen",
    avatar_url: null,
    avatar_color: "#4A90D9",
  },
  jordan: {
    id: "u-002",
    email: "jordan@nexus.dev",
    username: "jordan",
    display_name: "Jordan Park",
    avatar_url: null,
    avatar_color: "#E07A5F",
  },
  priya: {
    id: "u-003",
    email: "priya@nexus.dev",
    username: "priya",
    display_name: "Priya Kapoor",
    avatar_url: null,
    avatar_color: "#81B29A",
  },
  lin: {
    id: "u-004",
    email: "lin@nexus.dev",
    username: "lin",
    display_name: "Lin Wei",
    avatar_url: null,
    avatar_color: "#D4A359",
  },
};

export function createInitialWorkspaces(): MockWorkspace[] {
  return [
    {
      id: "ws-001",
      name: "Acme Engineering",
      slug: "acme-eng",
      icon_emoji: "⚡",
      description: "Core product, architecture, and platform workspace",
      owner_id: "u-001",
      created_at: isoOffset(-90),
      updated_at: isoOffset(-1),
    },
    {
      id: "ws-002",
      name: "AI Research Lab",
      slug: "ai-research",
      icon_emoji: "🧪",
      description: "Knowledge graph experiments, local LLM benchmarks, and prototypes",
      owner_id: "u-001",
      created_at: isoOffset(-45),
      updated_at: isoOffset(-2),
    },
  ];
}

export function createInitialMembers(): MockMember[] {
  return [
    { user_id: "u-001", display_name: "Maya Chen", username: "maya", avatar_url: null, avatar_color: "#4A90D9", role: "owner" },
    { user_id: "u-002", display_name: "Jordan Park", username: "jordan", avatar_url: null, avatar_color: "#E07A5F", role: "editor" },
    { user_id: "u-003", display_name: "Priya Kapoor", username: "priya", avatar_url: null, avatar_color: "#81B29A", role: "editor" },
    { user_id: "u-004", display_name: "Lin Wei", username: "lin", avatar_url: null, avatar_color: "#D4A359", role: "viewer" },
  ];
}

export function createInitialPages(): MockPage[] {
  return [
    {
      id: "p-001",
      workspace_id: "ws-001",
      title: "Design System v3",
      icon_emoji: "📐",
      parent_page_id: null,
      sort_order: 0,
      is_favorited: true,
      content_type: "doc",
      cover_image_url: "linear-gradient(135deg, hsl(250 80% 35%), hsl(280 60% 50%))",
      content_text: `<h1>Design System v3</h1><p>This document outlines the updated design system for NexusOS, including color tokens, typography, spacing, and component patterns.</p><h2>Color Tokens</h2><p>All colors use HSL with CSS custom properties for theme-ability. The palette targets WCAG AA contrast ratios in both dark and light themes.</p><blockquote><p>Every color decision should be intentional — avoid one-off hex values in component styles.</p></blockquote><h2>Typography</h2><ul><li><strong>DM Sans</strong> — headings and display text</li><li><strong>Figtree</strong> — body copy and UI chrome</li><li><strong>JetBrains Mono</strong> — code blocks and identifiers</li></ul>`,
      is_deleted: false,
      deleted_at: null,
      created_at: isoOffset(-60),
      updated_at: isoOffset(-1),
    },
    {
      id: "p-001a",
      workspace_id: "ws-001",
      title: "Color Tokens",
      icon_emoji: "🎨",
      parent_page_id: "p-001",
      sort_order: 0,
      is_favorited: false,
      content_type: "doc",
      cover_image_url: null,
      content_text: `<h1>Color Tokens</h1><p>Semantic surface, text, border, and accent variables shared across dark and light modes.</p><ul><li><code>--bg-base</code> — Primary canvas background</li><li><code>--bg-surface</code> — Elevated cards and panels</li><li><code>--accent</code> — Interactive focus and primary CTAs</li></ul>`,
      is_deleted: false,
      deleted_at: null,
      created_at: isoOffset(-55),
      updated_at: isoOffset(-4),
    },
    {
      id: "p-001b",
      workspace_id: "ws-001",
      title: "Typography Scale",
      icon_emoji: "🔤",
      parent_page_id: "p-001",
      sort_order: 1,
      is_favorited: false,
      content_type: "doc",
      cover_image_url: null,
      content_text: `<h1>Typography Scale</h1><p>Consistent modular scale from 11px metadata captions up to 30px workspace greetings.</p>`,
      is_deleted: false,
      deleted_at: null,
      created_at: isoOffset(-52),
      updated_at: isoOffset(-12),
    },
    {
      id: "p-002",
      workspace_id: "ws-001",
      title: "Q2 Product Roadmap",
      icon_emoji: "🗺️",
      parent_page_id: null,
      sort_order: 1,
      is_favorited: true,
      content_type: "doc",
      cover_image_url: null,
      content_text: `<h1>Q2 Product Roadmap</h1><p>Core engineering milestones for the upcoming release cycle.</p><h2>Phase 1 — Sync &amp; Graph</h2><ul><li>Ship CRDT collaborative editor sync over WebSockets</li><li>Auto-link pages, tasks, and decisions in the Knowledge Graph</li></ul><h2>Phase 2 — Autonomous Agents</h2><ul><li>Scheduled workspace QA and doc curation agents</li><li>Visual workflow execution inspector with step-level logs</li></ul><h2>Phase 3 — Meeting Intelligence</h2><ul><li>Chrome Extension audio capture with speaker diarization</li><li>One-click action item conversion to Kanban tasks</li></ul>`,
      is_deleted: false,
      deleted_at: null,
      created_at: isoOffset(-48),
      updated_at: isoOffset(-2),
    },
    {
      id: "p-003",
      workspace_id: "ws-001",
      title: "API Docs — Auth",
      icon_emoji: "🔧",
      parent_page_id: null,
      sort_order: 2,
      is_favorited: false,
      content_type: "doc",
      cover_image_url: null,
      content_text: `<h1>Authentication API</h1><p>NexusOS uses short-lived HS256 JWT access tokens paired with rotating refresh tokens stored in PostgreSQL.</p><h2>Endpoints</h2><h3>POST /api/v1/auth/register</h3><p>Creates a user with bcrypt (cost 12) password hashing and returns a token pair.</p><h3>POST /api/v1/auth/login</h3><p>Authenticates by email or username and issues access + refresh tokens.</p><h3>POST /api/v1/auth/refresh</h3><p>Exchanges a valid refresh token for a fresh token pair and revokes the previous token immediately.</p>`,
      is_deleted: false,
      deleted_at: null,
      created_at: isoOffset(-42),
      updated_at: isoOffset(-5),
    },
    {
      id: "p-003a",
      workspace_id: "ws-001",
      title: "JWT Flow & Security",
      icon_emoji: "🔑",
      parent_page_id: "p-003",
      sort_order: 0,
      is_favorited: false,
      content_type: "doc",
      cover_image_url: null,
      content_text: `<h1>JWT Flow &amp; Security</h1><p>Access tokens expire in 15 minutes; refresh tokens rotate on every use with a 30-day sliding window.</p>`,
      is_deleted: false,
      deleted_at: null,
      created_at: isoOffset(-40),
      updated_at: isoOffset(-38),
    },
    {
      id: "p-004",
      workspace_id: "ws-001",
      title: "Sprint 14 Retro",
      icon_emoji: "📊",
      parent_page_id: null,
      sort_order: 3,
      is_favorited: false,
      content_type: "doc",
      cover_image_url: null,
      content_text: `<h1>Sprint 14 Retrospective</h1><h2>What went well</h2><ul><li>Shipped sidebar redesign and command palette ahead of schedule</li><li>Zero P0 incidents across the release window</li></ul><h2>What could improve</h2><ul><li>PR review turnaround — 3 PRs waited 48h+</li><li>Better async handoffs for meeting action items</li></ul><h2>Commitments</h2><ul><li>Adopt a 24h SLA for engineering PR reviews</li><li>Convert all meeting action items directly into tracked board tasks</li></ul>`,
      is_deleted: false,
      deleted_at: null,
      created_at: isoOffset(-14),
      updated_at: isoOffset(-3),
    },
    {
      id: "p-005",
      workspace_id: "ws-001",
      title: "Onboarding Guide",
      icon_emoji: "🚀",
      parent_page_id: null,
      sort_order: 4,
      is_favorited: true,
      content_type: "doc",
      cover_image_url: null,
      content_text: `<h1>Welcome to Acme Engineering</h1><p>Everything a new teammate needs during week one.</p><h2>Day 1</h2><ul><li>Run <code>docker compose up -d</code> to spin up Postgres, Redis, MinIO, and Mailpit</li><li>Review the <strong>Design System v3</strong> and <strong>API Docs — Auth</strong> pages</li><li>Install the NexusOS Chrome Extension for meeting audio capture</li></ul><h2>First Week</h2><ul><li>Pick up a starter task on the Kanban board</li><li>Shadow a sprint planning session and review the Decision Log</li></ul>`,
      is_deleted: false,
      deleted_at: null,
      created_at: isoOffset(-70),
      updated_at: isoOffset(-45),
    },
    {
      id: "p-trash-1",
      workspace_id: "ws-001",
      title: "Deprecated GraphQL RFC (v1)",
      icon_emoji: "🗄️",
      parent_page_id: null,
      sort_order: 99,
      is_favorited: false,
      content_type: "doc",
      cover_image_url: null,
      content_text: `<h1>Deprecated GraphQL RFC</h1><p>Superseded after deciding on REST + WebSockets for simplicity and streaming performance.</p>`,
      is_deleted: true,
      deleted_at: isoOffset(-3),
      created_at: isoOffset(-80),
      updated_at: isoOffset(-3),
    },
  ];
}

export function createInitialTasks(): MockTask[] {
  return [
    {
      id: "t-001",
      workspace_id: "ws-001",
      title: "Finalize color tokens for dark & light mode",
      description: "Audit all surface, border, and badge colors for WCAG AA contrast compliance.",
      status: "todo",
      priority: "high",
      assignee_user_id: "u-001",
      assignee_display_name: "Maya Chen",
      assignee_avatar_color: "#4A90D9",
      due_date: dateOffset(2),
      labels: ["design", "frontend"],
      sort_order: 0,
      completed_at: null,
      created_at: isoOffset(-6),
      updated_at: isoOffset(-1),
    },
    {
      id: "t-002",
      workspace_id: "ws-001",
      title: "Set up GitHub Actions CI for Go + Next.js",
      description: "Run typecheck, unit tests, production build, go vet, and go test on every PR.",
      status: "todo",
      priority: "medium",
      assignee_user_id: "u-003",
      assignee_display_name: "Priya Kapoor",
      assignee_avatar_color: "#81B29A",
      due_date: dateOffset(5),
      labels: ["infra", "ci"],
      sort_order: 1,
      completed_at: null,
      created_at: isoOffset(-5),
      updated_at: isoOffset(-2),
    },
    {
      id: "t-003",
      workspace_id: "ws-001",
      title: "Benchmark Whisper local transcription latency",
      description: "Measure ggml-base.en vs ggml-small.en on 30-minute meeting recordings.",
      status: "todo",
      priority: "low",
      assignee_user_id: "u-004",
      assignee_display_name: "Lin Wei",
      assignee_avatar_color: "#D4A359",
      due_date: dateOffset(7),
      labels: ["ai", "meetings"],
      sort_order: 2,
      completed_at: null,
      created_at: isoOffset(-4),
      updated_at: isoOffset(-4),
    },
    {
      id: "t-004",
      workspace_id: "ws-001",
      title: "Migrate auth to JWT refresh token rotation",
      description: "Revoke old refresh tokens on use and alert on replay attempts.",
      status: "in_progress",
      priority: "critical",
      assignee_user_id: "u-001",
      assignee_display_name: "Maya Chen",
      assignee_avatar_color: "#4A90D9",
      due_date: dateOffset(-2),
      labels: ["security", "backend"],
      sort_order: 0,
      completed_at: null,
      created_at: isoOffset(-10),
      updated_at: isoOffset(-1),
    },
    {
      id: "t-005",
      workspace_id: "ws-001",
      title: "Review PR #234 — Knowledge Graph force layout",
      description: "Verify drag-to-connect edge creation and node filtering performance with 100+ nodes.",
      status: "in_progress",
      priority: "medium",
      assignee_user_id: "u-002",
      assignee_display_name: "Jordan Park",
      assignee_avatar_color: "#E07A5F",
      due_date: dateOffset(1),
      labels: ["frontend", "graph"],
      sort_order: 1,
      completed_at: null,
      created_at: isoOffset(-4),
      updated_at: isoOffset(-1),
    },
    {
      id: "t-006",
      workspace_id: "ws-001",
      title: "Add workflow execution step inspector",
      description: "Highlight completed and active nodes during workflow runs with live log timeline.",
      status: "in_review",
      priority: "high",
      assignee_user_id: "u-002",
      assignee_display_name: "Jordan Park",
      assignee_avatar_color: "#E07A5F",
      due_date: dateOffset(0),
      labels: ["workflows", "ux"],
      sort_order: 0,
      completed_at: null,
      created_at: isoOffset(-8),
      updated_at: isoOffset(-1),
    },
    {
      id: "t-007",
      workspace_id: "ws-001",
      title: "Ship Chrome Extension meeting audio capture",
      description: "Manifest V3 offscreen audio recorder with automatic WebM upload and speaker metadata.",
      status: "done",
      priority: "high",
      assignee_user_id: "u-003",
      assignee_display_name: "Priya Kapoor",
      assignee_avatar_color: "#81B29A",
      due_date: dateOffset(-4),
      labels: ["extension", "meetings"],
      sort_order: 0,
      completed_at: isoOffset(-3),
      created_at: isoOffset(-15),
      updated_at: isoOffset(-3),
    },
    {
      id: "t-008",
      workspace_id: "ws-001",
      title: "Add ⌘K global command palette & search",
      description: "Keyboard-first search across pages, tasks, and workspace routes.",
      status: "done",
      priority: "low",
      assignee_user_id: "u-004",
      assignee_display_name: "Lin Wei",
      assignee_avatar_color: "#D4A359",
      due_date: dateOffset(-6),
      labels: ["ux"],
      sort_order: 1,
      completed_at: isoOffset(-5),
      created_at: isoOffset(-12),
      updated_at: isoOffset(-5),
    },
  ];
}

export function createInitialTaskComments(): MockTaskComment[] {
  return [
    {
      id: "tc-001",
      task_id: "t-004",
      user_id: "u-002",
      content: "Verified refresh token hashing in PostgreSQL. Ready for final review once rate limits are added.",
      created_at: isoOffset(-1, -4),
    },
    {
      id: "tc-002",
      task_id: "t-004",
      user_id: "u-001",
      content: "Adding production SECRET_KEY validation and unit tests today.",
      created_at: isoOffset(0, -3),
    },
    {
      id: "tc-003",
      task_id: "t-001",
      user_id: "u-003",
      content: "Dark mode contrast ratio on secondary text looks great at 4.8:1.",
      created_at: isoOffset(-1, -2),
    },
  ];
}

export function createInitialNotifications(): MockNotification[] {
  return [
    {
      id: "n-001",
      workspace_id: "ws-001",
      type: "mention",
      title: "Jordan mentioned you in Design System v3",
      body: "Can we lock down the new accent tokens before Sprint 15 kickoff?",
      entity_type: "page",
      entity_id: "p-001",
      actor_display_name: "Jordan Park",
      actor_avatar_color: "#E07A5F",
      is_read: false,
      created_at: isoOffset(0, -2),
    },
    {
      id: "n-002",
      workspace_id: "ws-001",
      type: "assignment",
      title: "Task assigned: Migrate auth to JWT refresh token rotation",
      body: "Marked as Critical priority with security & backend labels.",
      entity_type: "task",
      entity_id: "t-004",
      actor_display_name: "Priya Kapoor",
      actor_avatar_color: "#81B29A",
      is_read: false,
      created_at: isoOffset(0, -6),
    },
    {
      id: "n-003",
      workspace_id: "ws-001",
      type: "agent",
      title: "Doc Curator found 2 stale documentation pages",
      body: "Review suggestions in AI Agents to refresh Onboarding Guide and JWT Flow.",
      entity_type: "agent",
      entity_id: "ag-001",
      actor_display_name: "Doc Curator",
      actor_avatar_color: "#7C5CFC",
      is_read: false,
      created_at: isoOffset(-1),
    },
    {
      id: "n-004",
      workspace_id: "ws-001",
      type: "comment",
      title: "Priya commented on Sprint 14 Retro",
      body: "Loved the 24h PR review SLA — let's automate reminders in Workflows.",
      entity_type: "page",
      entity_id: "p-004",
      actor_display_name: "Priya Kapoor",
      actor_avatar_color: "#81B29A",
      is_read: true,
      created_at: isoOffset(-2),
    },
  ];
}

export function createInitialDecisions(): MockDecision[] {
  return [
    {
      id: "dec-001",
      workspace_id: "ws-001",
      title: "Adopt Go + chi for the core API and WebSocket hub",
      summary: "Standardize backend services on Go 1.25 with chi, sqlx, and a single-binary WebSocket hub instead of Node microservices.",
      rationale: "Lower memory footprint under concurrent WebSocket rooms, predictable goroutine scheduling for background transcription/workflows, and fast static compilation.",
      status: "active",
      source_type: "manual",
      decided_at: isoOffset(-18),
      created_at: isoOffset(-18),
    },
    {
      id: "dec-002",
      workspace_id: "ws-001",
      title: "Use Yjs CRDTs with IndexedDB for local-first editing",
      summary: "All collaborative documents and whiteboards store incremental CRDT updates locally in IndexedDB and sync over WebSockets.",
      rationale: "Guarantees conflict-free merges during offline edits and instant page transitions without waiting for server round-trips.",
      status: "active",
      source_type: "meeting",
      decided_at: isoOffset(-11),
      created_at: isoOffset(-11),
    },
    {
      id: "dec-003",
      workspace_id: "ws-001",
      title: "Run local-first AI via Ollama with optional Claude Code escalation",
      summary: "Default workspace AI queries route to local Ollama models (gemma3, deepseek-coder), with opt-in Claude Code for deep repo tasks.",
      rationale: "Keeps sensitive workspace docs private on-premise while still giving engineers agentic codebase reasoning when needed.",
      status: "active",
      source_type: "ai_extracted",
      decided_at: isoOffset(-5),
      created_at: isoOffset(-5),
    },
    {
      id: "dec-004",
      workspace_id: "ws-001",
      title: "Deprecate GraphQL gateway in favor of typed REST + WebSockets",
      summary: "Consolidated all API endpoints under /api/v1 REST routes and dedicated WebSocket rooms.",
      rationale: "Eliminated schema duplication and simplified caching, rate limiting, and file streaming.",
      status: "superseded",
      source_type: "workflow",
      decided_at: isoOffset(-32),
      created_at: isoOffset(-32),
    },
  ];
}

export function createInitialMeetings(): MockMeeting[] {
  return [
    {
      id: "mt-001",
      workspace_id: "ws-001",
      title: "Sprint 15 Architecture Sync",
      description: "Live walkthrough of the Knowledge Graph sync engine and AI agent scheduling.",
      mode: "planning",
      status: "live",
      scheduled_at: isoOffset(0, 0),
      ended_at: null,
      agenda_items: [
        { id: "ag-i1", text: "Review Knowledge Graph auto-sync performance", completed: true },
        { id: "ag-i2", text: "Finalize JWT refresh rotation rollout plan", completed: false },
        { id: "ag-i3", text: "Demo Workflow execution inspector", completed: false },
      ],
      action_items: [
        { id: "act-1", text: "Add rate limit metrics to Health Dashboard", assignee_user_id: "u-003", completed: false },
        { id: "act-2", text: "Publish Chrome Extension setup instructions", assignee_user_id: "u-002", completed: true, converted_task_id: "t-007" },
      ],
      notes: "## Live Notes\n- Graph sync now links pages, tasks, and decisions in < 40ms.\n- Agreed to ship the interactive Demo Mode on Cloud Run for external reviewers.\n- Next focus: automated workflow triggers on new meeting transcripts.",
      participant_ids: ["u-001", "u-002", "u-003"],
      recording_storage_key: null,
      recording_file_name: null,
      transcript_status: "none",
      transcript_text: "",
      transcript_segments: [],
      recording_metadata: [],
      created_at: isoOffset(-1),
    },
    {
      id: "mt-002",
      workspace_id: "ws-001",
      title: "Weekly Frontend & Design Standup",
      description: "Align on Design System v3 tokens, whiteboard tools, and accessibility polish.",
      mode: "standup",
      status: "scheduled",
      scheduled_at: isoOffset(1, 2),
      ended_at: null,
      agenda_items: [
        { id: "ag-i4", text: "Dark/light theme token sign-off", completed: false },
        { id: "ag-i5", text: "Review keyboard navigation in Command Palette", completed: false },
      ],
      action_items: [
        { id: "act-3", text: "Share updated Figma spacing tokens", assignee_user_id: "u-004", completed: false },
      ],
      notes: "Bring screenshots of any remaining low-contrast components.",
      participant_ids: ["u-001", "u-002", "u-004"],
      recording_storage_key: null,
      recording_file_name: null,
      transcript_status: "none",
      transcript_text: "",
      transcript_segments: [],
      recording_metadata: [],
      created_at: isoOffset(-2),
    },
    {
      id: "mt-003",
      workspace_id: "ws-001",
      title: "Q2 AI Agents & Transcription Kickoff",
      description: "Reviewed local Whisper transcription pipeline and autonomous agent suggestion approvals.",
      mode: "brainstorm",
      status: "ended",
      scheduled_at: isoOffset(-3),
      ended_at: isoOffset(-3, 1),
      agenda_items: [
        { id: "ag-i6", text: "Evaluate Whisper ggml-base.en accuracy", completed: true },
        { id: "ag-i7", text: "Define human-in-the-loop accept/dismiss UX for agents", completed: true },
      ],
      action_items: [
        { id: "act-4", text: "Create Doc Curator and Sprint Planner seed agents", assignee_user_id: "u-001", completed: true },
        { id: "act-5", text: "Wire action item conversion to Kanban board", assignee_user_id: "u-002", completed: false },
      ],
      notes: "## Summary\nTeam aligned on keeping all AI agent mutations suggestion-first so humans explicitly accept or dismiss proposed edits.",
      participant_ids: ["u-001", "u-002", "u-003", "u-004"],
      recording_storage_key: "recordings/ws-001/mt-003.webm",
      recording_file_name: "q2-ai-kickoff.webm",
      transcript_status: "completed",
      transcript_text: "Maya Chen: Thanks everyone for joining the Q2 AI kickoff. Today we want to lock in how agents propose workspace updates without surprising users.\nJordan Park: Making every agent output a reviewable suggestion with Accept and Dismiss buttons keeps trust high.\nPriya Kapoor: Agreed. On the transcription side, Whisper base.en processes a 20-minute meeting in under 35 seconds locally and pairs cleanly with speaker timestamps from the Chrome extension.",
      transcript_segments: [
        { start: 0, end: 11200, speaker: "Maya Chen", text: "Thanks everyone for joining the Q2 AI kickoff. Today we want to lock in how agents propose workspace updates without surprising users." },
        { start: 11500, end: 21400, speaker: "Jordan Park", text: "Making every agent output a reviewable suggestion with Accept and Dismiss buttons keeps trust high." },
        { start: 22000, end: 36800, speaker: "Priya Kapoor", text: "Agreed. On the transcription side, Whisper base.en processes a 20-minute meeting in under 35 seconds locally and pairs cleanly with speaker timestamps from the Chrome extension." },
      ],
      recording_metadata: [
        { type: "speaker_change", name: "Maya Chen", timestamp: 0 },
        { type: "speaker_change", name: "Jordan Park", timestamp: 11500 },
        { type: "speaker_change", name: "Priya Kapoor", timestamp: 22000 },
      ],
      created_at: isoOffset(-5),
    },
  ];
}

export function createInitialGraph(): { nodes: MockGraphNode[]; edges: MockGraphEdge[] } {
  const nodes: MockGraphNode[] = [
    { id: "gn-1", entity_type: "page", entity_id: "p-001", label: "Design System v3", created_at: isoOffset(-20) },
    { id: "gn-2", entity_type: "page", entity_id: "p-002", label: "Q2 Product Roadmap", created_at: isoOffset(-19) },
    { id: "gn-3", entity_type: "page", entity_id: "p-003", label: "API Docs — Auth", created_at: isoOffset(-18) },
    { id: "gn-4", entity_type: "task", entity_id: "t-001", label: "Color Tokens Audit", created_at: isoOffset(-6) },
    { id: "gn-5", entity_type: "task", entity_id: "t-004", label: "JWT Refresh Rotation", created_at: isoOffset(-10) },
    { id: "gn-6", entity_type: "decision", entity_id: "dec-001", label: "Go + chi Core API", created_at: isoOffset(-18) },
    { id: "gn-7", entity_type: "decision", entity_id: "dec-002", label: "Yjs Local-First CRDTs", created_at: isoOffset(-11) },
    { id: "gn-8", entity_type: "workflow", entity_id: "wf-001", label: "Meeting → Tasks Pipeline", created_at: isoOffset(-9) },
    { id: "gn-9", entity_type: "meeting", entity_id: "mt-001", label: "Sprint 15 Architecture Sync", created_at: isoOffset(-1) },
    { id: "gn-10", entity_type: "concept", entity_id: "c-001", label: "Local-First Architecture", created_at: isoOffset(-15) },
  ];

  const edges: MockGraphEdge[] = [
    { id: "ge-1", source_node_id: "gn-1", target_node_id: "gn-4", edge_type: "drives", origin: "explicit", confidence: 1.0 },
    { id: "ge-2", source_node_id: "gn-2", target_node_id: "gn-7", edge_type: "depends_on", origin: "explicit", confidence: 0.96 },
    { id: "ge-3", source_node_id: "gn-3", target_node_id: "gn-5", edge_type: "documents", origin: "explicit", confidence: 1.0 },
    { id: "ge-4", source_node_id: "gn-6", target_node_id: "gn-3", edge_type: "informs", origin: "ai_inferred", confidence: 0.91 },
    { id: "ge-5", source_node_id: "gn-7", target_node_id: "gn-10", edge_type: "implements", origin: "explicit", confidence: 0.95 },
    { id: "ge-6", source_node_id: "gn-2", target_node_id: "gn-8", edge_type: "includes", origin: "ai_inferred", confidence: 0.88 },
    { id: "ge-7", source_node_id: "gn-9", target_node_id: "gn-5", edge_type: "discusses", origin: "ai_inferred", confidence: 0.87 },
    { id: "ge-8", source_node_id: "gn-9", target_node_id: "gn-8", edge_type: "triggers", origin: "explicit", confidence: 0.94 },
    { id: "ge-9", source_node_id: "gn-2", target_node_id: "gn-1", edge_type: "references", origin: "explicit", confidence: 0.92 },
  ];

  return { nodes, edges };
}

export function createInitialAgents(): MockAgent[] {
  return [
    {
      id: "ag-001",
      workspace_id: "ws-001",
      name: "Doc Curator",
      agent_type: "documentation",
      description: "Audits documentation pages for staleness, broken cross-links, and missing API examples.",
      is_active: true,
      last_active_at: isoOffset(0, -3),
      created_at: isoOffset(-25),
    },
    {
      id: "ag-002",
      workspace_id: "ws-001",
      name: "Sprint Planner",
      agent_type: "planning",
      description: "Monitors overdue tasks, unbalanced assignee workloads, and upcoming sprint deadlines.",
      is_active: true,
      last_active_at: isoOffset(0, -5),
      created_at: isoOffset(-20),
    },
    {
      id: "ag-003",
      workspace_id: "ws-001",
      name: "Spec QA Guardian",
      agent_type: "qa",
      description: "Cross-checks architectural decisions against open engineering tasks for contradictions.",
      is_active: false,
      last_active_at: isoOffset(-3),
      created_at: isoOffset(-14),
    },
  ];
}

export function createInitialSuggestions(): MockSuggestion[] {
  return [
    {
      id: "sug-001",
      agent_id: "ag-001",
      suggestion_type: "refresh_doc",
      title: "Refresh Onboarding Guide (not updated in 45 days)",
      reasoning: "Onboarding Guide still references legacy setup scripts and is missing the new Demo Mode quickstart and Chrome Extension steps.",
      status: "pending",
      created_at: isoOffset(0, -3),
    },
    {
      id: "sug-002",
      agent_id: "ag-001",
      suggestion_type: "link_pages",
      title: "Cross-link JWT Flow & Security with API Docs — Auth",
      reasoning: "Both pages define token expiry windows independently; linking them prevents drift if refresh policy changes.",
      status: "pending",
      created_at: isoOffset(-1),
    },
    {
      id: "sug-003",
      agent_id: "ag-001",
      suggestion_type: "archive_doc",
      title: "Archive Deprecated GraphQL RFC (v1)",
      reasoning: "Marked superseded by Decision dec-004 (REST + WebSockets).",
      status: "accepted",
      created_at: isoOffset(-3),
    },
    {
      id: "sug-004",
      agent_id: "ag-002",
      suggestion_type: "flag_overdue",
      title: "Escalate overdue critical task: Migrate auth to JWT refresh rotation",
      reasoning: "Task t-004 is 2 days past its target date and blocks the production security checklist.",
      status: "pending",
      created_at: isoOffset(0, -4),
    },
    {
      id: "sug-005",
      agent_id: "ag-003",
      suggestion_type: "verify_spec",
      title: "Confirm WebSocket origin allowlist matches ALLOWED_ORIGINS",
      reasoning: "Decision dec-001 commits to strict CORS/origin validation on the Go API server.",
      status: "pending",
      created_at: isoOffset(-2),
    },
  ];
}

export function createInitialWorkflows(): MockWorkflow[] {
  return [
    {
      id: "wf-001",
      workspace_id: "ws-001",
      title: "Meeting Transcript → Action Tasks",
      description: "Summarizes finished meeting transcripts with AI, extracts action items, creates Kanban tasks, and notifies assignees.",
      workflow_type: "automation",
      trigger_type: "event",
      trigger_config: { event: "meeting.transcript.completed" },
      definition: {
        start: "n-trigger",
        nodes: [
          { id: "n-trigger", type: "trigger", label: "Transcript Ready", subLabel: "event", x: 60, y: 180 },
          { id: "n-summarize", type: "summarize", label: "AI Summarize", subLabel: "gemma3:4b", x: 280, y: 180 },
          { id: "n-extract", type: "extract_tasks", label: "Extract Tasks", subLabel: "action items", x: 500, y: 120 },
          { id: "n-notify", type: "notification", label: "Notify Team", subLabel: "inbox", x: 500, y: 260 },
          { id: "n-end", type: "end", label: "Done", x: 740, y: 180 },
        ],
        transitions: [
          { from: "n-trigger", to: "n-summarize" },
          { from: "n-summarize", to: "n-extract", label: "has actions" },
          { from: "n-summarize", to: "n-notify", label: "summary" },
          { from: "n-extract", to: "n-end" },
          { from: "n-notify", to: "n-end" },
        ],
      },
      version: 3,
      is_active: true,
      created_at: isoOffset(-14),
      updated_at: isoOffset(-2),
    },
    {
      id: "wf-002",
      workspace_id: "ws-001",
      title: "Weekly Stale Doc Audit",
      description: "Scans workspace pages untouched for 30+ days, classifies priority, and routes review approvals to page owners.",
      workflow_type: "automation",
      trigger_type: "schedule",
      trigger_config: { cron: "0 9 * * 1" },
      definition: {
        start: "n-trig-2",
        nodes: [
          { id: "n-trig-2", type: "trigger", label: "Monday 9 AM", subLabel: "schedule", x: 60, y: 180 },
          { id: "n-classify", type: "classify", label: "Score Staleness", subLabel: "AI", x: 290, y: 180 },
          { id: "n-approval", type: "approval", label: "Owner Review", subLabel: "human", x: 520, y: 180 },
          { id: "n-end-2", type: "end", label: "Complete", x: 740, y: 180 },
        ],
        transitions: [
          { from: "n-trig-2", to: "n-classify" },
          { from: "n-classify", to: "n-approval" },
          { from: "n-approval", to: "n-end-2" },
        ],
      },
      version: 2,
      is_active: true,
      created_at: isoOffset(-10),
      updated_at: isoOffset(-4),
    },
  ];
}

export function createInitialExecutions(): {
  executions: MockWorkflowExecution[];
  logs: MockExecutionLog[];
} {
  const executions: MockWorkflowExecution[] = [
    {
      id: "exec-001",
      workflow_id: "wf-001",
      workspace_id: "ws-001",
      status: "completed",
      current_node_id: "n-end",
      started_at: isoOffset(-3, 1),
      completed_at: isoOffset(-3, 1),
      workflow_version: 3,
      failure_reason: null,
    },
    {
      id: "exec-002",
      workflow_id: "wf-002",
      workspace_id: "ws-001",
      status: "completed",
      current_node_id: "n-end-2",
      started_at: isoOffset(-1, -4),
      completed_at: isoOffset(-1, -4),
      workflow_version: 2,
      failure_reason: null,
    },
  ];

  const logs: MockExecutionLog[] = [
    { id: "log-1", execution_id: "exec-001", node_id: "n-trigger", event_type: "node_exited", event_data: { message: "Triggered by Q2 AI Agents & Transcription Kickoff" }, occurred_at: isoOffset(-3, 1) },
    { id: "log-2", execution_id: "exec-001", node_id: "n-summarize", event_type: "ai_node_completed", event_data: { message: "Generated 3-bullet executive summary in 1.2s" }, occurred_at: isoOffset(-3, 1) },
    { id: "log-3", execution_id: "exec-001", node_id: "n-extract", event_type: "node_exited", event_data: { message: "Extracted 2 action items and synced to Kanban" }, occurred_at: isoOffset(-3, 1) },
    { id: "log-4", execution_id: "exec-001", node_id: "n-notify", event_type: "node_exited", event_data: { message: "Notified 3 workspace members" }, occurred_at: isoOffset(-3, 1) },
    { id: "log-5", execution_id: "exec-002", node_id: "n-trig-2", event_type: "node_exited", event_data: { message: "Scheduled Monday audit started" }, occurred_at: isoOffset(-1, -4) },
    { id: "log-6", execution_id: "exec-002", node_id: "n-classify", event_type: "ai_node_completed", event_data: { message: "Identified 2 stale pages older than 30 days" }, occurred_at: isoOffset(-1, -4) },
    { id: "log-7", execution_id: "exec-002", node_id: "n-approval", event_type: "node_exited", event_data: { message: "Queued review suggestions for Maya Chen" }, occurred_at: isoOffset(-1, -4) },
  ];

  return { executions, logs };
}

export function createInitialWhiteboards(): MockWhiteboard[] {
  return [
    {
      id: "wb-001",
      workspace_id: "ws-001",
      title: "NexusOS System Architecture",
      thumbnail_url: null,
      crdt_state: JSON.stringify({
        stickies: [
          { id: "st-1", x: 60, y: 60, text: "Next.js 15 Frontend\nTipTap + Zustand + Dexie", color: "blue" },
          { id: "st-2", x: 300, y: 60, text: "Go 1.25 API + WS Hub\nchi + sqlx + JWT", color: "green" },
          { id: "st-3", x: 540, y: 60, text: "Postgres + Redis + MinIO\nLocal Ollama + Whisper", color: "yellow" },
          { id: "st-4", x: 300, y: 230, text: "Chrome Extension (MV3)\nMeeting Audio Capture", color: "pink" },
        ],
        shapes: [
          { id: "sh-1", type: "arrow", x1: 235, y1: 110, x2: 295, y2: 110, color: "hsl(250 80% 65%)" },
          { id: "sh-2", type: "arrow", x1: 475, y1: 110, x2: 535, y2: 110, color: "hsl(142 50% 55%)" },
          { id: "sh-3", type: "arrow", x1: 380, y1: 225, x2: 380, y2: 175, color: "hsl(330 80% 70%)" },
        ],
      }),
      created_at: isoOffset(-12),
      updated_at: isoOffset(-1),
    },
    {
      id: "wb-002",
      workspace_id: "ws-001",
      title: "Sprint 15 Brainstorm",
      thumbnail_url: null,
      crdt_state: JSON.stringify({
        stickies: [
          { id: "st-5", x: 80, y: 90, text: "One-click Live Demo on Cloud Run", color: "yellow" },
          { id: "st-6", x: 310, y: 90, text: "Knowledge Graph drag-to-connect", color: "blue" },
          { id: "st-7", x: 195, y: 250, text: "Ship CI for Go + Frontend tests", color: "green" },
        ],
        shapes: [],
      }),
      created_at: isoOffset(-4),
      updated_at: isoOffset(-2),
    },
  ];
}

export function createInitialActivity(): MockActivityEvent[] {
  return [
    {
      id: "ev-001",
      workspace_id: "ws-001",
      actor_user_id: "u-001",
      event_type: "update",
      entity_type: "page",
      entity_id: "p-001",
      entity_label: "Design System v3",
      entity_title: "Design System v3",
      metadata: null,
      is_undone: false,
      created_at: isoOffset(0, -1),
    },
    {
      id: "ev-002",
      workspace_id: "ws-001",
      actor_user_id: "u-002",
      event_type: "update",
      entity_type: "task",
      entity_id: "t-006",
      entity_label: "Add workflow execution step inspector",
      entity_title: "Add workflow execution step inspector",
      metadata: null,
      is_undone: false,
      created_at: isoOffset(0, -3),
    },
    {
      id: "ev-003",
      workspace_id: "ws-001",
      actor_user_id: "u-003",
      event_type: "create",
      entity_type: "meeting",
      entity_id: "mt-001",
      entity_label: "Sprint 15 Architecture Sync",
      entity_title: "Sprint 15 Architecture Sync",
      metadata: null,
      is_undone: false,
      created_at: isoOffset(-1),
    },
    {
      id: "ev-004",
      workspace_id: "ws-001",
      actor_user_id: "u-001",
      event_type: "create",
      entity_type: "decision",
      entity_id: "dec-003",
      entity_label: "Run local-first AI via Ollama",
      entity_title: "Run local-first AI via Ollama",
      metadata: null,
      is_undone: false,
      created_at: isoOffset(-2),
    },
    {
      id: "ev-005",
      workspace_id: "ws-001",
      actor_user_id: "u-004",
      event_type: "delete",
      entity_type: "page",
      entity_id: "p-trash-1",
      entity_label: "Deprecated GraphQL RFC (v1)",
      entity_title: "Deprecated GraphQL RFC (v1)",
      metadata: null,
      is_undone: false,
      created_at: isoOffset(-3),
    },
  ];
}

export function createInitialConversations(): {
  conversations: MockConversation[];
  messages: MockAIMessage[];
  files: MockConversationFile[];
} {
  return {
    conversations: [
      {
        id: "conv-001",
        workspace_id: "ws-001",
        title: "Sprint 15 priorities & blockers",
        created_at: isoOffset(-1),
        updated_at: isoOffset(0, -2),
      },
    ],
    messages: [
      {
        id: "msg-001",
        conversation_id: "conv-001",
        role: "user",
        content: "Summarize our top priorities and any overdue work this week.",
        created_at: isoOffset(0, -2),
      },
      {
        id: "msg-002",
        conversation_id: "conv-001",
        role: "assistant",
        content:
          "Here is your workspace snapshot for **Acme Engineering**:\n\n- **Overdue Critical Task:** *Migrate auth to JWT refresh token rotation* (assigned to Maya Chen).\n- **In Review:** *Add workflow execution step inspector* (Jordan Park).\n- **Upcoming:** *Finalize color tokens for dark & light mode* and *Set up GitHub Actions CI*.\n- **Doc Health:** 2 pages (*Onboarding Guide*, *JWT Flow & Security*) haven't been updated in 30+ days — Doc Curator has queued suggestions in **AI Agents**.",
        created_at: isoOffset(0, -2),
      },
    ],
    files: [],
  };
}
