package model

import (
	"time"

	"github.com/google/uuid"
)

type AIAgent struct {
	ID                 uuid.UUID       `db:"id" json:"id"`
	WorkspaceID        uuid.UUID       `db:"workspace_id" json:"workspace_id"`
	Name               string          `db:"name" json:"name"`
	AgentType          string          `db:"agent_type" json:"agent_type"`
	Description        *string         `db:"description" json:"description"`
	IsActive           bool            `db:"is_active" json:"is_active"`
	Permissions        NullableJSON `db:"permissions" json:"permissions"`
	EventSubscriptions NullableJSON `db:"event_subscriptions" json:"event_subscriptions"`
	Memory             NullableJSON `db:"memory" json:"memory"`
	LastActiveAt       *time.Time      `db:"last_active_at" json:"last_active_at"`
	CreatedByUserID    uuid.UUID       `db:"created_by_user_id" json:"created_by_user_id"`
	CreatedAt          time.Time       `db:"created_at" json:"created_at"`
	UpdatedAt          time.Time       `db:"updated_at" json:"updated_at"`
}

type AIAgentSuggestion struct {
	ID                uuid.UUID       `db:"id" json:"id"`
	AgentID           uuid.UUID       `db:"agent_id" json:"agent_id"`
	WorkspaceID       uuid.UUID       `db:"workspace_id" json:"workspace_id"`
	SuggestionType    string          `db:"suggestion_type" json:"suggestion_type"`
	Title             string          `db:"title" json:"title"`
	Reasoning         string          `db:"reasoning" json:"reasoning"`
	Payload           NullableJSON `db:"payload" json:"payload"`
	AffectedEntityIDs NullableJSON `db:"affected_entity_ids" json:"affected_entity_ids"`
	Status            string          `db:"status" json:"status"`
	AcceptedByUserID  *uuid.UUID      `db:"accepted_by_user_id" json:"accepted_by_user_id"`
	AcceptedAt        *time.Time      `db:"accepted_at" json:"accepted_at"`
	DismissedAt       *time.Time      `db:"dismissed_at" json:"dismissed_at"`
	ExpiresAt         *time.Time      `db:"expires_at" json:"expires_at"`
	CreatedAt         time.Time       `db:"created_at" json:"created_at"`
}

const (
	AgentTypeAssistant = "assistant"
	AgentTypeMonitor   = "monitor"
	AgentTypeReviewer  = "reviewer"
	AgentTypeOrganizer = "organizer"

	SuggestionStatusPending   = "pending"
	SuggestionStatusAccepted  = "accepted"
	SuggestionStatusDismissed = "dismissed"
	SuggestionStatusExpired   = "expired"
)
