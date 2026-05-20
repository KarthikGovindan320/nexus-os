package model

import (
	"time"

	"github.com/google/uuid"
)

type Meeting struct {
	ID              uuid.UUID    `db:"id" json:"id"`
	WorkspaceID     uuid.UUID    `db:"workspace_id" json:"workspace_id"`
	Title           string       `db:"title" json:"title"`
	Description     *string      `db:"description" json:"description"`
	Mode            string       `db:"mode" json:"mode"`
	Status          string       `db:"status" json:"status"`
	ScheduledAt     time.Time    `db:"scheduled_at" json:"scheduled_at"`
	EndedAt         *time.Time   `db:"ended_at" json:"ended_at"`
	AgendaItems     NullableJSON `db:"agenda_items" json:"agenda_items"`
	Notes           string       `db:"notes" json:"notes"`
	ActionItems     NullableJSON `db:"action_items" json:"action_items"`
	CreatedByUserID uuid.UUID    `db:"created_by_user_id" json:"created_by_user_id"`
	CreatedAt       time.Time    `db:"created_at" json:"created_at"`
	UpdatedAt       time.Time    `db:"updated_at" json:"updated_at"`
	IsDeleted       bool         `db:"is_deleted" json:"is_deleted"`

	RecordingStorageKey *string  `db:"recording_storage_key" json:"recording_storage_key"`
	RecordingFileName   *string  `db:"recording_file_name" json:"recording_file_name"`
	RecordingSizeBytes  *int64   `db:"recording_size_bytes" json:"recording_size_bytes"`
	RecordingMetadata   NullableJSON `db:"recording_metadata" json:"recording_metadata"`
	TranscriptStatus    string   `db:"transcript_status" json:"transcript_status"`
	TranscriptText      string   `db:"transcript_text" json:"transcript_text"`
	TranscriptSegments  NullableJSON `db:"transcript_segments" json:"transcript_segments"`
	GoogleEventID       *string  `db:"google_event_id" json:"google_event_id"`
}

type MeetingParticipant struct {
	ID        uuid.UUID  `db:"id" json:"id"`
	MeetingID uuid.UUID  `db:"meeting_id" json:"meeting_id"`
	UserID    uuid.UUID  `db:"user_id" json:"user_id"`
	Role      string     `db:"role" json:"role"`
	JoinedAt  *time.Time `db:"joined_at" json:"joined_at"`
}

type MeetingParticipantDetail struct {
	UserID      uuid.UUID `db:"user_id" json:"user_id"`
	Role        string    `db:"role" json:"role"`
	DisplayName string    `db:"display_name" json:"display_name"`
	AvatarColor string    `db:"avatar_color" json:"avatar_color"`
}

const (
	MeetingModeStandup    = "standup"
	MeetingModePlanning   = "planning"
	MeetingModeIncident   = "incident"
	MeetingModeBrainstorm = "brainstorm"
	MeetingModeGeneral    = "general"

	MeetingStatusScheduled = "scheduled"
	MeetingStatusLive      = "live"
	MeetingStatusEnded     = "ended"
	MeetingStatusCancelled = "cancelled"
)
