CREATE TABLE IF NOT EXISTS meetings (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id        UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    title               TEXT NOT NULL,
    description         TEXT,
    mode                TEXT NOT NULL DEFAULT 'general'
                        CHECK (mode IN ('standup','planning','incident','brainstorm','general')),
    status              TEXT NOT NULL DEFAULT 'scheduled'
                        CHECK (status IN ('scheduled','live','ended','cancelled')),
    scheduled_at        TIMESTAMPTZ NOT NULL,
    ended_at            TIMESTAMPTZ,
    agenda_items        JSONB NOT NULL DEFAULT '[]'::jsonb,
    notes               TEXT NOT NULL DEFAULT '',
    action_items        JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_by_user_id  UUID NOT NULL REFERENCES users(id),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    is_deleted          BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS idx_meetings_workspace ON meetings (workspace_id);
CREATE INDEX IF NOT EXISTS idx_meetings_workspace_status ON meetings (workspace_id, status, is_deleted);
CREATE INDEX IF NOT EXISTS idx_meetings_scheduled ON meetings (scheduled_at);

CREATE TABLE IF NOT EXISTS meeting_participants (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    meeting_id   UUID NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role         TEXT NOT NULL DEFAULT 'participant'
                 CHECK (role IN ('organizer','participant','observer')),
    joined_at    TIMESTAMPTZ,
    UNIQUE (meeting_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_meeting_participants_meeting ON meeting_participants (meeting_id);
CREATE INDEX IF NOT EXISTS idx_meeting_participants_user ON meeting_participants (user_id);
