-- Add previous_state for undo support
ALTER TABLE activity_events ADD COLUMN IF NOT EXISTS previous_state JSONB;
ALTER TABLE activity_events ADD COLUMN IF NOT EXISTS is_undone BOOLEAN NOT NULL DEFAULT false;
