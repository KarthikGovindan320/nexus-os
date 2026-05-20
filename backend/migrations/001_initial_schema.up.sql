-- NexusOS 2.0 Database Schema
-- PostgreSQL 16+

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- Users & Authentication
-- ============================================================

CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email           TEXT NOT NULL UNIQUE,
    username        TEXT NOT NULL UNIQUE,
    display_name    TEXT NOT NULL,
    password_hash   TEXT NOT NULL,
    avatar_url      TEXT,
    avatar_color    TEXT NOT NULL DEFAULT '#7C5CFC',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at    TIMESTAMPTZ,
    is_active       BOOLEAN NOT NULL DEFAULT true,
    email_verified  BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX idx_users_email ON users (email);
CREATE INDEX idx_users_username ON users (username);

CREATE TABLE refresh_tokens (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash  TEXT NOT NULL UNIQUE,
    device_name TEXT,
    ip_address  TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at  TIMESTAMPTZ NOT NULL,
    last_used_at TIMESTAMPTZ,
    is_revoked  BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX idx_refresh_tokens_user ON refresh_tokens (user_id);
CREATE INDEX idx_refresh_tokens_hash ON refresh_tokens (token_hash);

CREATE TABLE password_resets (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash  TEXT NOT NULL UNIQUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at  TIMESTAMPTZ NOT NULL,
    used_at     TIMESTAMPTZ
);

-- ============================================================
-- Workspaces
-- ============================================================

CREATE TABLE workspaces (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        TEXT NOT NULL,
    slug        TEXT NOT NULL UNIQUE,
    description TEXT,
    icon_emoji  TEXT DEFAULT '🚀',
    icon_url    TEXT,
    owner_id    UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    is_archived BOOLEAN NOT NULL DEFAULT false,
    settings    JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX idx_workspaces_owner ON workspaces (owner_id);
CREATE INDEX idx_workspaces_slug ON workspaces (slug);

CREATE TABLE workspace_members (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id        UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role                TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
    joined_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    invited_by_user_id  UUID REFERENCES users(id),
    UNIQUE (workspace_id, user_id)
);

CREATE INDEX idx_workspace_members_workspace ON workspace_members (workspace_id);
CREATE INDEX idx_workspace_members_user ON workspace_members (user_id);

CREATE TABLE workspace_invitations (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id        UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    invited_email       TEXT NOT NULL,
    invited_by_user_id  UUID NOT NULL REFERENCES users(id),
    role                TEXT NOT NULL CHECK (role IN ('editor', 'viewer')),
    token               TEXT NOT NULL UNIQUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at          TIMESTAMPTZ NOT NULL,
    accepted_at         TIMESTAMPTZ,
    is_expired          BOOLEAN NOT NULL DEFAULT false
);

-- ============================================================
-- Pages & Content
-- ============================================================

CREATE TABLE pages (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id            UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    parent_page_id          UUID REFERENCES pages(id) ON DELETE CASCADE,
    title                   TEXT NOT NULL DEFAULT 'Untitled',
    icon_emoji              TEXT,
    cover_image_url         TEXT,
    content_type            TEXT NOT NULL DEFAULT 'document' CHECK (content_type IN ('document', 'code', 'kanban', 'database')),
    content_json            JSONB,
    content_text            TEXT,
    yjs_state               BYTEA,
    created_by_user_id      UUID NOT NULL REFERENCES users(id),
    last_edited_by_user_id  UUID REFERENCES users(id),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    sort_order              REAL NOT NULL DEFAULT 0.0,
    is_deleted              BOOLEAN NOT NULL DEFAULT false,
    deleted_at              TIMESTAMPTZ,
    word_count              INTEGER NOT NULL DEFAULT 0,
    is_locked               BOOLEAN NOT NULL DEFAULT false,
    embedding_updated_at    TIMESTAMPTZ
);

CREATE INDEX idx_pages_workspace ON pages (workspace_id);
CREATE INDEX idx_pages_parent ON pages (parent_page_id);
CREATE INDEX idx_pages_workspace_deleted ON pages (workspace_id, is_deleted);
CREATE INDEX idx_pages_fulltext ON pages USING gin (to_tsvector('english', coalesce(title, '') || ' ' || coalesce(content_text, '')));

CREATE TABLE page_favorites (
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    page_id      UUID NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    favorited_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, page_id)
);

CREATE TABLE page_versions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    page_id             UUID NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
    version_number      INTEGER NOT NULL,
    snapshot_json       JSONB,
    yjs_state           BYTEA,
    created_by_user_id  UUID NOT NULL REFERENCES users(id),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    description         TEXT,
    is_named            BOOLEAN NOT NULL DEFAULT false,
    name                TEXT,
    UNIQUE (page_id, version_number)
);

CREATE INDEX idx_page_versions_page ON page_versions (page_id);

-- ============================================================
-- Tasks
-- ============================================================

CREATE TABLE tasks (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id            UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    page_id                 UUID REFERENCES pages(id) ON DELETE SET NULL,
    title                   TEXT NOT NULL,
    description             TEXT,
    status                  TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'in_review', 'done', 'cancelled')),
    priority                TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('critical', 'high', 'medium', 'low', 'none')),
    assignee_user_id        UUID REFERENCES users(id) ON DELETE SET NULL,
    created_by_user_id      UUID NOT NULL REFERENCES users(id),
    due_date                DATE,
    completed_at            TIMESTAMPTZ,
    sort_order              REAL NOT NULL DEFAULT 0.0,
    labels                  TEXT[] NOT NULL DEFAULT '{}',
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    is_deleted              BOOLEAN NOT NULL DEFAULT false,
    extracted_from_page_id  UUID REFERENCES pages(id),
    extracted_at            TIMESTAMPTZ
);

CREATE INDEX idx_tasks_workspace ON tasks (workspace_id);
CREATE INDEX idx_tasks_page ON tasks (page_id);
CREATE INDEX idx_tasks_assignee ON tasks (assignee_user_id);
CREATE INDEX idx_tasks_workspace_status ON tasks (workspace_id, status, is_deleted);

CREATE TABLE task_comments (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id     UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    user_id     UUID NOT NULL REFERENCES users(id),
    content     TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    is_deleted  BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX idx_task_comments_task ON task_comments (task_id);

-- ============================================================
-- Files
-- ============================================================

CREATE TABLE file_attachments (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id        UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    page_id             UUID REFERENCES pages(id) ON DELETE SET NULL,
    uploaded_by_user_id UUID NOT NULL REFERENCES users(id),
    original_filename   TEXT NOT NULL,
    stored_filename     TEXT NOT NULL,
    mime_type           TEXT NOT NULL,
    size_bytes          BIGINT NOT NULL,
    storage_bucket      TEXT NOT NULL,
    storage_key         TEXT NOT NULL,
    thumbnail_key       TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    is_deleted          BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX idx_files_workspace ON file_attachments (workspace_id);
CREATE INDEX idx_files_page ON file_attachments (page_id);

-- ============================================================
-- Sync Engine
-- ============================================================

CREATE TABLE operation_log (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL,
    client_node_id  TEXT NOT NULL,
    operation_type  TEXT NOT NULL,
    entity_id       UUID NOT NULL,
    vector_clock    JSONB NOT NULL,
    payload         JSONB NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL,
    received_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    sequence_number BIGSERIAL NOT NULL
);

CREATE INDEX idx_oplog_workspace_seq ON operation_log (workspace_id, sequence_number);
CREATE INDEX idx_oplog_workspace_entity ON operation_log (workspace_id, entity_id);
CREATE INDEX idx_oplog_client ON operation_log (client_node_id);

-- ============================================================
-- AI
-- ============================================================

CREATE TABLE ai_conversations (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title        TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    is_archived  BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX idx_ai_convos_workspace_user ON ai_conversations (workspace_id, user_id);

CREATE TABLE ai_messages (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id   UUID NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
    role              TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
    content           TEXT NOT NULL,
    context_page_ids  UUID[],
    model_used        TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    latency_ms        INTEGER,
    token_count       INTEGER
);

CREATE INDEX idx_ai_messages_convo ON ai_messages (conversation_id);

CREATE TABLE workspace_embeddings (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id        UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    entity_type         TEXT NOT NULL,
    entity_id           UUID NOT NULL,
    chunk_index         INTEGER NOT NULL DEFAULT 0,
    chroma_document_id  TEXT NOT NULL,
    content_hash        TEXT NOT NULL,
    model_used          TEXT NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (workspace_id, entity_type, entity_id, chunk_index)
);

CREATE INDEX idx_embeddings_workspace_type ON workspace_embeddings (workspace_id, entity_type);

-- ============================================================
-- Notifications
-- ============================================================

CREATE TABLE notifications (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type            TEXT NOT NULL,
    title           TEXT NOT NULL,
    body            TEXT,
    entity_type     TEXT,
    entity_id       UUID,
    actor_user_id   UUID REFERENCES users(id),
    is_read         BOOLEAN NOT NULL DEFAULT false,
    read_at         TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    metadata        JSONB
);

CREATE INDEX idx_notifications_user_unread ON notifications (workspace_id, user_id, is_read, created_at DESC);

-- ============================================================
-- Knowledge Graph
-- ============================================================

CREATE TABLE graph_nodes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    entity_type     TEXT NOT NULL,
    entity_id       UUID NOT NULL,
    label           TEXT NOT NULL,
    embedding_id    TEXT,
    last_embedded_at TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    is_deleted      BOOLEAN NOT NULL DEFAULT false,
    UNIQUE (workspace_id, entity_type, entity_id)
);

CREATE INDEX idx_graph_nodes_workspace_type ON graph_nodes (workspace_id, entity_type);

CREATE TABLE graph_edges (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    source_node_id  UUID NOT NULL REFERENCES graph_nodes(id) ON DELETE CASCADE,
    target_node_id  UUID NOT NULL REFERENCES graph_nodes(id) ON DELETE CASCADE,
    edge_type       TEXT NOT NULL,
    origin          TEXT NOT NULL CHECK (origin IN ('explicit', 'structural', 'semantic', 'temporal')),
    confidence      REAL,
    created_by_user_id UUID REFERENCES users(id),
    metadata        JSONB,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    is_deleted      BOOLEAN NOT NULL DEFAULT false,
    UNIQUE (source_node_id, target_node_id, edge_type)
);

CREATE INDEX idx_graph_edges_workspace_source ON graph_edges (workspace_id, source_node_id);
CREATE INDEX idx_graph_edges_workspace_target ON graph_edges (workspace_id, target_node_id);

CREATE TABLE graph_snapshots (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id   UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    snapshot_data  JSONB NOT NULL,
    node_count     INTEGER NOT NULL,
    edge_count     INTEGER NOT NULL,
    computed_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at     TIMESTAMPTZ NOT NULL
);

-- ============================================================
-- Workflows
-- ============================================================

CREATE TABLE workflows (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id        UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    title               TEXT NOT NULL,
    description         TEXT,
    workflow_type       TEXT NOT NULL CHECK (workflow_type IN ('sequential', 'parallel', 'conditional')),
    trigger_type        TEXT NOT NULL CHECK (trigger_type IN ('manual', 'event', 'schedule', 'webhook')),
    trigger_config      JSONB,
    definition          JSONB NOT NULL,
    version             INTEGER NOT NULL DEFAULT 1,
    is_active           BOOLEAN NOT NULL DEFAULT true,
    created_by_user_id  UUID NOT NULL REFERENCES users(id),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    is_deleted          BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX idx_workflows_workspace_active ON workflows (workspace_id, is_active);

CREATE TABLE workflow_executions (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id             UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
    workspace_id            UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    workflow_version        INTEGER NOT NULL,
    status                  TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'paused', 'waiting_for_input', 'completed', 'failed', 'cancelled')),
    current_node_id         TEXT,
    runtime_context         JSONB NOT NULL DEFAULT '{}'::jsonb,
    trigger_data            JSONB,
    started_at              TIMESTAMPTZ,
    completed_at            TIMESTAMPTZ,
    failed_at               TIMESTAMPTZ,
    failure_reason          TEXT,
    initiated_by_user_id    UUID REFERENCES users(id),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_wf_exec_workspace_status ON workflow_executions (workspace_id, status);

CREATE TABLE workflow_execution_logs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    execution_id    UUID NOT NULL REFERENCES workflow_executions(id) ON DELETE CASCADE,
    workspace_id    UUID NOT NULL,
    node_id         TEXT NOT NULL,
    event_type      TEXT NOT NULL,
    event_data      JSONB,
    actor_user_id   UUID REFERENCES users(id),
    occurred_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_wf_exec_log_execution ON workflow_execution_logs (execution_id, occurred_at);

-- ============================================================
-- Decisions
-- ============================================================

CREATE TABLE decisions (
    id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id                UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    title                       TEXT NOT NULL,
    summary                     TEXT NOT NULL,
    rationale                   TEXT,
    alternatives_considered     JSONB,
    status                      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'superseded', 'reversed', 'archived')),
    superseded_by_decision_id   UUID REFERENCES decisions(id),
    source_type                 TEXT NOT NULL CHECK (source_type IN ('manual', 'meeting', 'discussion', 'ai_extracted')),
    source_id                   UUID,
    participants                JSONB NOT NULL DEFAULT '[]'::jsonb,
    decided_at                  TIMESTAMPTZ NOT NULL,
    created_by_user_id          UUID NOT NULL REFERENCES users(id),
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
    is_deleted                  BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX idx_decisions_workspace_status ON decisions (workspace_id, status);

CREATE TABLE decision_links (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    decision_id         UUID NOT NULL REFERENCES decisions(id) ON DELETE CASCADE,
    entity_type         TEXT NOT NULL,
    entity_id           UUID NOT NULL,
    link_type           TEXT NOT NULL,
    created_by_user_id  UUID NOT NULL REFERENCES users(id),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (decision_id, entity_type, entity_id)
);

-- ============================================================
-- AI Agents
-- ============================================================

CREATE TABLE ai_agents (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id        UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name                TEXT NOT NULL,
    agent_type          TEXT NOT NULL CHECK (agent_type IN ('assistant', 'monitor', 'reviewer', 'organizer')),
    description         TEXT,
    is_active           BOOLEAN NOT NULL DEFAULT true,
    permissions         JSONB NOT NULL DEFAULT '{}'::jsonb,
    event_subscriptions JSONB NOT NULL DEFAULT '[]'::jsonb,
    memory              JSONB NOT NULL DEFAULT '{}'::jsonb,
    last_active_at      TIMESTAMPTZ,
    created_by_user_id  UUID NOT NULL REFERENCES users(id),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_ai_agents_workspace_active ON ai_agents (workspace_id, is_active);

CREATE TABLE ai_agent_suggestions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id            UUID NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
    workspace_id        UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    suggestion_type     TEXT NOT NULL,
    title               TEXT NOT NULL,
    reasoning           TEXT NOT NULL,
    payload             JSONB NOT NULL,
    affected_entity_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    status              TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'dismissed', 'expired')),
    accepted_by_user_id UUID REFERENCES users(id),
    accepted_at         TIMESTAMPTZ,
    dismissed_at        TIMESTAMPTZ,
    expires_at          TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_ai_suggestions_workspace_status ON ai_agent_suggestions (workspace_id, status, created_at DESC);

-- ============================================================
-- Whiteboards
-- ============================================================

CREATE TABLE whiteboards (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id        UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    title               TEXT NOT NULL DEFAULT 'Untitled Whiteboard',
    crdt_state          BYTEA,
    thumbnail_url       TEXT,
    associated_page_id  UUID REFERENCES pages(id),
    created_by_user_id  UUID NOT NULL REFERENCES users(id),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    is_deleted          BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX idx_whiteboards_workspace ON whiteboards (workspace_id, is_deleted);

-- ============================================================
-- Health & Analytics
-- ============================================================

CREATE TABLE workspace_health_snapshots (
    id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id                UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    knowledge_freshness_score   REAL NOT NULL,
    fragmentation_score         REAL NOT NULL,
    workflow_bottleneck_count   INTEGER NOT NULL,
    task_overload_count         INTEGER NOT NULL,
    stale_page_count            INTEGER NOT NULL,
    duplicate_cluster_count     INTEGER NOT NULL,
    unresolved_decision_count   INTEGER NOT NULL,
    computed_at                 TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_health_snapshots_workspace ON workspace_health_snapshots (workspace_id, computed_at DESC);

CREATE TABLE activity_events (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    actor_user_id   UUID NOT NULL REFERENCES users(id),
    event_type      TEXT NOT NULL,
    entity_type     TEXT NOT NULL,
    entity_id       UUID NOT NULL,
    entity_title    TEXT,
    metadata        JSONB,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_activity_workspace ON activity_events (workspace_id, created_at DESC);

-- ============================================================
-- Triggers for updated_at
-- ============================================================

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_workspaces_updated_at BEFORE UPDATE ON workspaces FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_pages_updated_at BEFORE UPDATE ON pages FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_tasks_updated_at BEFORE UPDATE ON tasks FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_workflows_updated_at BEFORE UPDATE ON workflows FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_decisions_updated_at BEFORE UPDATE ON decisions FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_ai_agents_updated_at BEFORE UPDATE ON ai_agents FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_whiteboards_updated_at BEFORE UPDATE ON whiteboards FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
