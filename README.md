# NexusOS

**A local-first collaborative workspace combining rich docs, Kanban tasks, a force-directed knowledge graph, visual workflow automation, whiteboards, meeting transcription, decision logs, and autonomous AI agents.**

**Live demo:** https://nexus-os-639026421453.asia-south1.run.app *(click **Try Live Demo** on `/login` to explore the seeded **Acme Engineering** workspace — changes stay local in your browser session)*

![NexusOS collaborative workspace dashboard](docs/workspace.jpg)

NexusOS unifies the tools engineering teams usually split across Notion, Linear, Miro, Loom, and workflow builders into one cohesive platform backed by a Go 1.25 API, WebSockets, PostgreSQL, Redis, MinIO, local Ollama / Whisper AI, and a Manifest V3 Chrome Extension.

## Try it in a minute

1. Open the live demo and click **Try Live Demo** (or sign in with `maya@chen.dev` / `password123`).
2. Browse **Home** for live task breakdown, recent pages, decisions, and activity metrics.
3. Open **All Pages** to edit rich TipTap documents (headings, task lists, code blocks, tables, emoji icons, and cover gradients), favorite pages, or soft-delete and restore them from **Trash**.
4. Drag tasks across columns on **Tasks**, add comments, or open **Meetings → Sprint 15 Architecture Sync** to convert an action item directly into a tracked board task (with synced completion state).
5. Explore **Graph** (auto-synced force-directed knowledge graph with drag-to-connect edges), **Workflows** (visual node editor + step-by-step execution logs), **Whiteboards** (interactive stickies & shapes canvas), **Decisions**, **AI Agents** (run an agent and accept/dismiss suggestions), **Health**, and the **Nexus AI** side panel (`Sparkles` button in the topbar) or **⌘K** command palette.

## Key features

- **Collaborative Docs & Page Tree:** Nested page hierarchy, favorites, TipTap rich-text editor (Yjs CRDT-ready), cover banners, emoji pickers, and soft-delete Trash with restore and permanent removal.
- **Kanban Task Board:** Drag-and-drop columns (`@dnd-kit`), custom columns, priorities, due dates, labels, member assignments, task comments, and undo toasts.
- **Knowledge Graph:** Force-directed SVG graph linking pages, tasks, decisions, meetings, workflows, and concepts with auto-sync, type filtering, confidence sliders, and drag-to-connect edges.
- **Visual Workflows:** Node-and-transition workflow builder (`trigger`, logic, human approval, AI summarize/classify, workspace actions) with execution history and node-level execution log inspection.
- **Meetings & Transcription:** Live/scheduled/past meeting rooms, collaborative notes, agendas, speaker-diarized Whisper transcripts, action-item-to-task conversion, and Google Calendar sync.
- **Decision Log:** Chronological architecture decision record (ADR) timeline with status/source filters, rationale tracking, and involved members.
- **Autonomous AI Agents & Assistant Panel:** Background workspace agents (`Doc Curator`, `Sprint Planner`, `Spec QA`) generating human-reviewable suggestions, plus a multi-conversation AI chat panel supporting local Ollama models and optional Claude Code integration.
- **Whiteboards:** Interactive freeform canvas with draggable sticky notes, shapes, arrows, pen drawing, and persisted canvas state.
- **Workspace Health & Undoable Activity:** Live counts for pages, tasks, stale docs (>30 days), and overdue tasks alongside an activity audit trail.
- **Chrome Extension (Manifest V3):** Offscreen tab audio capture for browser meetings (`extension/`) that uploads recordings and speaker metadata directly to NexusOS.

## Architecture

```text
Nexus-2.0/
├── frontend/                   Next.js 15 + React 19 + TypeScript + Tailwind v4
│   ├── src/
│   │   ├── app/(auth)/         Login (with Demo Mode CTA), register, password reset
│   │   ├── app/(workspace)/    Home, pages, tasks, graph, workflows, meetings,
│   │   │                       decisions, agents, whiteboards, health, inbox,
│   │   │                       search, settings, trash
│   │   ├── components/         TipTap editor, sidebar, topbar, AI panel, ⌘K palette
│   │   ├── lib/mock/           Complete stateful in-memory API for Demo Mode
│   │   ├── lib/                Typed API client, WebSocket client, Dexie IndexedDB
│   │   └── stores/             Zustand stores (auth, workspace, undo)
│   └── tests/                  17 Node 24 native unit tests (mock API, utils, stores, ext)
├── backend/                    Go 1.25 API + WebSocket Hub
│   ├── cmd/api/                Server entrypoint, startup validation, auto-migrations
│   ├── internal/
│   │   ├── auth/               bcrypt (cost 12) + HS256 JWT + unit tests
│   │   ├── config/             Env config + production secret policy + unit tests
│   │   ├── handler/            22 REST/WS handler modules + unit tests
│   │   ├── middleware/         JWT auth, workspace RBAC, structured logging + unit tests
│   │   ├── ws/                 Room-scoped WebSocket hub + unit tests
│   │   ├── ollama/, claudecode/, transcribe/, gcal/, email/, scheduler/
│   └── migrations/             PostgreSQL SQL migrations (001–003)
├── extension/                  Chrome Manifest V3 meeting audio capture extension
├── nginx/                      Reverse proxy configuration
├── docker-compose.yml          Local PostgreSQL 16, Redis 7, MinIO, Mailpit
├── Dockerfile                  Two-stage Cloud Run container (Next.js standalone)
└── .github/workflows/ci.yml    GitHub Actions CI (Frontend Node 24 + Backend Go 1.25)
```

## Local development

### Quickstart — Interactive Demo Mode (frontend only)

Requires Node 24+.

```sh
cd frontend
cp .env.example .env.local
npm ci
NEXT_PUBLIC_MOCK_MODE=true npm run dev   # http://localhost:3000
```

Click **Try Live Demo** on `/login` (or sign in with `maya@chen.dev` / `password123`).

### Full-stack mode (Go backend + PostgreSQL + Redis + MinIO)

Requires Docker, Go 1.25+, and Node 24+.

```sh
# 1. Start PostgreSQL (5433), Redis (6379), MinIO (9000), and Mailpit (1025/8025)
docker compose up -d

# 2. Run the Go API server (http://localhost:8000)
cd backend
cp .env.example .env
go run ./cmd/api

# 3. Run the Next.js frontend against the live backend (http://localhost:3000)
cd ../frontend
NEXT_PUBLIC_MOCK_MODE=false npm run dev
```

### Chrome Extension

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select the `extension/` folder.
3. Sign in from the extension popup and start capturing audio in any Google Meet / Zoom / Teams browser tab.

## Tests & CI

GitHub Actions (`.github/workflows/ci.yml`) runs both frontend and backend quality gates on every push and pull request:

- **Frontend (`cd frontend`):**
  - `npm run typecheck` (`tsc --noEmit`)
  - `npm test` — **17 unit tests** via Node 24's built-in `node:test` runner covering the full mock API lifecycle (auth, pages/tree/trash, tasks/comments, decisions, search, meetings/action-item sync, knowledge graph, agents, workflows/executions, whiteboards, AI chat, notifications, health metrics, 401/404/409 errors), utility functions, Zustand stores, and Chrome extension Manifest V3 + JS syntax validation.
  - `NEXT_PUBLIC_MOCK_MODE=true npm run build` — standalone Next.js 15 production build.
- **Backend (`cd backend`):**
  - `go vet ./...`
  - `go test -race -v ./...` — **17 Go unit tests** across `internal/auth`, `internal/config`, `internal/middleware`, `internal/ws`, and `internal/handler` covering bcrypt hashing, HS256 JWT issuance/expiry/validation, production `SECRET_KEY` enforcement, Bearer auth middleware & context extraction, workspace-scoped WebSocket broadcasting and idempotent unregister, JSON/error helpers, health checks, and WebSocket origin validation.

## Deployment (Google Cloud Run)

The root `Dockerfile` builds a lightweight two-stage `node:24-slim` image serving the Next.js `.next/standalone` bundle in Interactive Demo Mode on port `8080`:

```sh
gcloud run deploy nexus-os --source . --region asia-south1 --allow-unauthenticated
```

## Tech stack

Next.js 15 · React 19 · TypeScript · Tailwind CSS v4 · TipTap / Yjs · Zustand · TanStack Query · Dexie · `@dnd-kit` · Go 1.25 · chi · sqlx · PostgreSQL 16 · Redis 7 · MinIO · Gorilla WebSocket · Ollama · Whisper · Chrome Manifest V3
