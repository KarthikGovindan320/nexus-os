package model

import (
	"time"

	"github.com/google/uuid"
)

type Decision struct {
	ID                     uuid.UUID       `db:"id" json:"id"`
	WorkspaceID            uuid.UUID       `db:"workspace_id" json:"workspace_id"`
	Title                  string          `db:"title" json:"title"`
	Summary                string          `db:"summary" json:"summary"`
	Rationale              *string         `db:"rationale" json:"rationale"`
	AlternativesConsidered NullableJSON `db:"alternatives_considered" json:"alternatives_considered"`
	Status                 string          `db:"status" json:"status"`
	SupersededByDecisionID *uuid.UUID      `db:"superseded_by_decision_id" json:"superseded_by_decision_id"`
	SourceType             string          `db:"source_type" json:"source_type"`
	SourceID               *uuid.UUID      `db:"source_id" json:"source_id"`
	Participants           NullableJSON `db:"participants" json:"participants"`
	DecidedAt              time.Time       `db:"decided_at" json:"decided_at"`
	CreatedByUserID        uuid.UUID       `db:"created_by_user_id" json:"created_by_user_id"`
	CreatedAt              time.Time       `db:"created_at" json:"created_at"`
	UpdatedAt              time.Time       `db:"updated_at" json:"updated_at"`
	IsDeleted              bool            `db:"is_deleted" json:"is_deleted"`
}

type DecisionLink struct {
	ID              uuid.UUID `db:"id" json:"id"`
	DecisionID      uuid.UUID `db:"decision_id" json:"decision_id"`
	EntityType      string    `db:"entity_type" json:"entity_type"`
	EntityID        uuid.UUID `db:"entity_id" json:"entity_id"`
	LinkType        string    `db:"link_type" json:"link_type"`
	CreatedByUserID uuid.UUID `db:"created_by_user_id" json:"created_by_user_id"`
	CreatedAt       time.Time `db:"created_at" json:"created_at"`
}

const (
	DecisionStatusActive     = "active"
	DecisionStatusSuperseded = "superseded"
	DecisionStatusReversed   = "reversed"
	DecisionStatusArchived   = "archived"

	DecisionSourceManual      = "manual"
	DecisionSourceMeeting     = "meeting"
	DecisionSourceDiscussion  = "discussion"
	DecisionSourceAIExtracted = "ai_extracted"
)
